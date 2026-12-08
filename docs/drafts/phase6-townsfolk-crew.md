# Phase 6 draft: Gullhaven townsfolk, crew quests and life on Driftwood Key

Written with ChatGPT from the prompt in the session scratchpad (gpt-people-2), then checked against the game.
Plain text below is the checked version. Nothing here is in code yet.

## Check notes

- **Lighthouse.** The prompt wrongly called Kestrel Light "the relit lighthouse". The light you relight is the Lantern Cays
  light (`lighthouse.js:1`, ROADMAP.md:65); Kestrel Light is the leaning, half-drowned tower on a sandbank
  (`landmarks.js:334`). Every "Kestrel Light relit" reaction is now "Lantern Cays light relit". Kitto's beam tip moved
  to the Lantern Cays jetty (Iwan's backstory jetty). Elowen's lamp oil is "for the cays light", since Old Ada is gone and
  the light has no keeper. Other Kestrel Light mentions (its landing, the drop, the wreck nearby) stay: they are places, not the beam.
- **No bream in the game** (NAMES.md:180). Bream became snapper five times (Morwenna, Demelza, Ansel, Peter), as in the
  earlier drafts.
- **Tilda's sister's shop** is Mrs Penhale's smokery (`missions.js:66`), as rescued-crew.md suggested.
- **Places.** No new named places. Checked: Tavari ruins exist (`ruins.js`); the Little Linnet sank off Kestrel Light
  (rescued-crew.md:57); Old Ada and the Lantern Cays jetty (`lighthouse.js:62`, rescued-crew.md:100); pollack in kelp
  (`species/batch4.js`). To confirm when built: a wreck near each of Whalebone, Kestrel Light and Emberpeak (the
  campfire draft already uses a Whalebone wreck line and an Emberpeak quay); Kestrel Light having a north landing is not used now.
- **New small things to build if kept:** a loose channel marker on Whalebone (Morwenna's favour), a rain store and a
  ropewalk wheel on Driftwood Key, a lookout tower for Iwan (ROADMAP.md:197 plans one), Peter's low seat at the landing.
- **Jobs** all come from the allowed list. Two net menders (Jory in Gullhaven, Peter on the Key) is fine, as noted before.
  Nobody took water keeper or animal carer; the island carer from the animals draft fills the second.
- **Materials** (ash, oak stave, iron hoop, hemp, cane, red thread, wool socks, lamp wick, cork floats) are plain trade
  goods with no prices. Ice for bait matches the no-freezer rule (ice, salt or smoke).
- Pronouns for the townsfolk are as ChatGPT wrote them; they are fictional characters and the code uses no pronouns for them yet.

---

Part A. Gullhaven townsfolk

1. Morwenna, harbour master

Personality — Morwenna keeps a close account of boats and weather, and knows which skippers will need telling twice.
Morning — “If you’re going out, leave me word where.”
Evening — “Tie up at the steps. The outer berth will be rough by dark.”
Rain — “Come under the office eaves. I can hear you from there.”
Storm — “Leave the boat where she is. The quay steps are under.”
Gossip and advice

* “There’s a wreck off Whalebone’s west point. At slack water you can see the ribs from above.”
* “Snapper work the drop outside Kestrel Light on the last of the flood.”
* “The terns nest at the far end of the Lantern Cays. Watch from the boat and they’ll carry on.”
* “When a smooth cap settles over Emberpeak, look for rain coming down the slope.”
* “The eastern fork of the mangrove canals carries branches after rain. The other fork has a deep bend worth fishing.”

First big fish — “Lay it on the boards and I’ll fetch the measure.”
First rescue at sea — “Tell me where you picked them up. I’ll put word round the quay.”
New boat — “Bring her past at low water. I’d like to see how she sits.”
Lantern Cays light relit — “I saw the lamp from the office steps. I’d forgotten how far it carried.”
First villager on Driftwood Key — “I’ll start leaving post for the Key in its own pigeonhole.”
Stranger — “Name of the boat, if she has one.”
Regular — “I’ve left you the berth with the sound ring.”
Friend — “Come in. You can tell me about the tide while I pour the tea.”
Favour — Bring back the loose channel marker that washed onto Whalebone.
Thanks — “That’s the one. I can put it back before someone follows the gap.”

2. Elowen, chandler

Personality — Elowen likes to hear what wore out before she takes a replacement down from the shelf.
Morning — “Come in while the oil cans are still cool.”
Evening — “I’ve put the good twine away. I know which drawer.”
Rain — “Hang your coat by the door. The sailcloth’s dry at present.”
Storm — “If you need a line, tell me how much deck you have to work with.”
Gossip and advice

* “There’s brass showing under a beam on the wreck near Kestrel Light. I saw it when the water cleared.”
* “The Lantern Cays have a sheltered landing on the inside. You can sort your gear there while the outer sandbars still have surf.”
* “After an onshore blow, walk the high shingle at Whalebone. Glass floats sometimes lodge against the driftwood.”
* “Try a strip of squid beside the kelp at dusk. Leave it just clear of the fronds.”
* “The wind off Emberpeak can come down in short bursts. Watch for dark patches moving across the water.”

First big fish — “Bring the net in when you’ve cleaned it. I’d like to see how the handle stood up.”
First rescue at sea — “Put that wet line on the floor. I’ll see whether it’s fit to use again.”
New boat — “Bring me the tiller length before I cut the cover.”
Lantern Cays light relit — “I’ve put lamp oil by for the cays light. It’s good to have that order again.”
First villager on Driftwood Key — “Send over a list when they’ve seen what the cupboard lacks.”
Stranger — “What are you fitting out?”
Regular — “The light line you like is on the lower shelf.”
Friend — “Come through to the bench. I’ve a block apart and could use a second pair of eyes.”
Favour — Bring her a sound glass stopper to fit an old oil flask.
Thanks — “It seats nicely. I can carry that flask in the boat again.”

3. Piran, shipwright

Personality — Piran will stop a conversation to listen to a creak, then pick up the same sentence once he knows where it came from.
Morning — “Mind the shavings. I’ve only just swept them into a heap.”
Evening — “If she’s still leaking, show me where before the light goes.”
Rain — “Put the timber under the shed roof. Leave it where the air can get round it.”
Storm — “Take the spare fenders from the peg. The quay will be hard on her tonight.”
Gossip and advice

* “There’s a wreck in the lee of Whalebone with a scarf joint still showing. Look where the long plank meets the short one.”
* “On Emberpeak’s east side, you can make out the Tavari quay beneath the black ledge. Wait for a clear day.”
* “There’s a cut through the kelp where the bottom turns to gravel. Pollack hold outside it when the tide runs.”
* “Watch the seabirds at the Lantern Cays from outside the surf. Their fishing water is deeper than the water where they land.”
* “A swell can reach the mouth of Gullhaven while the quay still looks flat. Watch the rise on the outer steps.”

First big fish — “She carried it, then. Where did you put the weight?”
First rescue at sea — “Bring her up tomorrow. A hard tow can loosen a fitting where you least expect it.”
New boat — “Let me hear what she sounds like at the berth.”
Lantern Cays light relit — “That light will save a few planks from being laid against the reef.”
First villager on Driftwood Key — “I’ll send a plane over. There’s always a door that needs easing.”
Stranger — “If it’s the boat, show me before you tell me.”
Regular — “Set her on the blocks you used last time.”
Friend — “Hold that end. You know where I want it by now.”
Favour — Bring a straight piece of ash for a tiller he has promised to mend.
Thanks — “Good grain. I can cut the curve without running across it.”

4. Jory, net mender

Personality — Jory works quietly until he reaches a knot he remembers tying for someone.
Morning — “Hang your wet net at the far end. The near rack’s dry.”
Evening — “Leave the tear open. I’ll see it better in the morning.”
Rain — “Pull the bench back a little. The drip’s found its way in.”
Storm — “Leave the loft door latched. I’ve enough loose mesh in here already.”
Gossip and advice

* “There’s a clean patch of sand beyond the roots in the mangrove canals. Try for mullet on the flood.”
* “The old wreck near Whalebone has wire sticking up from the stern. Fish the sand alongside if you want your line back.”
* “At the Lantern Cays, watch the terns that keep dipping. The ones sitting on the sand have finished their breakfast.”
* “You can find cork floats along Driftwood Key’s high-water line after a blow.”
* “When the tide eases at Kestrel Light, look for mackerel outside the landing rather than under the steps.”

First big fish — “Did it go into the net head first? That’s the part worth getting right.”
First rescue at sea — “Bring the line up here to dry. We’ll see where it stretched.”
New boat — “Leave a little room for the net where you can reach it.”
Lantern Cays light relit — “I used to see that light through the loft shutters. There it is again.”
First villager on Driftwood Key — “I’ll send a short net. They can hang it where the sand stays dry.”
Stranger — “Put the hole where I can see it.”
Regular — “I’ve still got the twine that matches yours.”
Friend — “Sit on the dry end. I work better with someone nearby.”
Favour — Find a smooth cork float to replace one on the net he uses himself.
Thanks — “That sits level with the others. I won’t have to retie the whole edge.”

5. Demelza, fisher

Personality — Demelza is patient with a fish and plain with anyone who keeps moving the bait.
Morning — “If you’re off to the flats, the water’s just coming in.”
Evening — “There’s time for a cast if your hands are still warm.”
Rain — “The fish are under it. Keep your spare clothes under cover.”
Storm — “Leave the hooks in the box. Come and help me bring that basket in.”
Gossip and advice

* “At Whalebone, fish the pale sand beside the kelp. The snapper come out where the weed ends.”
* “On the ebb, small fish wash out of the mangrove canals. Watch the water just beyond the roots.”
* “Terns dipping low off the Lantern Cays usually mean baitfish. A bird flying straight past has somewhere else to be.”
* “Try squid along the sand by the wreck off Emberpeak after dusk. Keep the hook out of the timbers.”
* “If the rain crosses Whalebone and wipes out the far point, shorten sail while you can still see Gullhaven.”

First big fish — “That’s a good fish. Tell me what it did just before it took.”
First rescue at sea — “I’ve put the kettle on. Bring them in when they’re ready.”
New boat — “Stand where you mean to fish. See if you can reach the net from there.”
Lantern Cays light relit — “I can come home after the evening bite now. I used to pack up early.”
First villager on Driftwood Key — “I’ll bring a fish over. They’ll have a pan by now, I should think.”
Stranger — “What were they taking?”
Regular — “There’s room on this side of the quay.”
Friend — “Bring your rod. I’ll show you where the bottom drops.”
Favour — Catch a small mackerel for the bait she plans to use at dawn.
Thanks — “Just the size I wanted. I’ll put it on ice beside mine.”

6. Kitto, lamplighter

Personality — Kitto notices who still has a light on and remembers which steps they will use to get home.
Morning — “Mind the ladder. I’m taking it back to the office.”
Evening — “Keep the inside of the quay. I haven’t lit the outer lamp yet.”
Rain — “Give me a moment with the glass. The wet’s got under the rim.”
Storm — “I’ve lit the office lamp. Come in by the door on the lee side.”
Gossip and advice

* “Stand on the jetty at the Lantern Cays at dusk. You can see how much farther the beam goes over water than over rock.”
* “At first light the terns leave the Lantern Cays low over the water. Follow with your eyes and you may see where they start feeding.”
* “The wreck off Whalebone shows a pale rib when the sun’s low. Look from the west point on a calm evening.”
* “If fog is coming in through the mangrove canals, the far roots go grey first. Turn while you can still see the fork.”
* “At Emberpeak, look for small fish in the clear water beside the shadow of the east ledge.”

First big fish — “Turn it a little towards the lamp. There’s colour under that fin.”
First rescue at sea — “I’ll leave the landing lamp turned towards the channel until they’re all ashore.”
New boat — “Bring her in after dusk sometime. We’ll see where the deck lamp casts its shadow.”
Lantern Cays light relit — “I stayed on the quay until the beam came round again. Then I went home.”
First villager on Driftwood Key — “I’ll take over a spare lamp. A new path looks different in the dark.”
Stranger — “Take care on the steps below the last lamp.”
Regular — “I’ll know it’s you if the little deck light is showing.”
Friend — “Walk with me a bit. I’ve the far end of the quay still to do.”
Favour — Fetch a length of flat lamp wick from Elowen for the quay lamp.
Thanks — “That fits the slot. The old wick had burnt almost to the clip.”
Part B. Rescued crew personal stories

1. Hedra, 24 — Red stitches

First step — Talk to Jory at the Gullhaven net loft and collect the scrap of sailcloth Hedra used to practise her corners.
Hedra — “There’s the crooked corner. I kept turning the cloth instead of moving my hand.”
Second step — Bring the scrap to Cadan on Driftwood Key and ask him for a piece of thread wax.
Hedra — “He still wraps it in cloth. I can tell where he’s pressed his thumb into it.”
Third step — Bring Hedra red thread from Elowen and help her mend a torn sail corner at her bench.
Hedra — “Hold that flat a moment. I’ll put my red stitches where they belong.”
Reward — A repaired sail with Hedra’s red stitches in the corner.
Closing line — “I’ll be able to pick that out when you’re quite a way from the quay.”

2. Agnes, 57 — Dry socks

First step — Speak to Morwenna about the old school ferry and collect its bench basket from the harbour office.
Agnes — “I thought the rope handle would have gone by now. I tied that on in a hurry.”
Second step — Bring sound cane from the bank above the mangrove canals.
Agnes — “This will take a bend without splitting. I can use it round the rim.”
Third step — Deliver clean wool socks from the Gullhaven market and set the mended basket by the Driftwood Key landing.
Agnes — “There. The next wet feet through here needn’t go home wet.”
Reward — A lidded deck basket for dry clothes.
Closing line — “Leave the lid resting loose. Someone with cold fingers will be glad of it.”

3. Bram, 38 — Flour on the flood

First step — Ask Morwenna which berth the flour boat used and take Bram to see it.
Bram — “That’s the ring. If you came in on the flood, the stern came round of its own accord.”
Second step — Load flour sacks at the market and sail with Bram to the quay on a rising tide.
Bram — “They’re still stacked. You can look under the cloth if you like.”
Third step — Carry the flour to Driftwood Key and deliver it to Maud with Bram.
Bram — “The last of it came ashore dry. That’s the bit I used to leave out when I told it.”
Reward — Bram teaches you how to use the tide to turn into a berth.
Closing line — “You can have the helm next time. I’ll see to the sacks.”

4. Maud, 33 — The old bread tins

First step — Sail with Maud to Kestrel Light and find the floating crate from the Little Linnet in the sheltered water below the landing.
Maud — “That’s my crate. The skipper put the rope round it himself.”
Second step — Take the dented tins to Piran in Gullhaven and bring them back with their rims straightened.
Maud — “The small one always sat crooked. It’s better now than when I brought it aboard.”
Third step — Bring flour from the Gullhaven market and bake a loaf with Maud on Driftwood Key.
Maud — “Tap the bottom. That’s the sound I was waiting for.”
Reward — Maud’s recipe for tin bread.
Closing line — “Cut some for the boat. Leave the end piece for me.”

5. Ansel, 19 — The shore in sight

First step — Fish with Ansel from the bank in the mangrove canals and catch a mullet there.
Ansel — “That’s how I used to stand behind the house. There was a root to put my foot on.”
Second step — Take Ansel in the boat along the shallows at Driftwood Key and anchor where he can still see the bottom.
Ansel — “I can see the anchor from here. Pass me the line when you’re ready.”
Third step — Fish the outer edge of the shallows with Ansel aboard and bring a snapper to the landing.
Ansel — “My hands shook a bit when the sand went dark. They settled once I had something to do.”
Reward — Ansel teaches you to work a handline along the edge of a flat.
Closing line — “I’d go out there again. The same way round, if that suits.”

6. Cadan, 66 — The loft broom

First step — Speak to Jory at the net loft and collect Cadan’s old broom with its split handle.
Cadan — “I used to set it behind the door where I couldn’t see it. Jory always knew where it was.”
Second step — Bring a straight ash offcut from Piran’s shed and help Cadan fit a new handle.
Cadan — “Leave the wood bare where the hands go. It’ll wear smooth soon enough.”
Third step — Sweep the Driftwood Key boat shed with Cadan and help him set the first repair plank on the bench.
Cadan — “That’s a clear floor. I can see where the little nails go now.”
Reward — A fitted ash rubbing strip for your boat.
Closing line — “I took longer over that plank than I did over the broom. That seems about right.”

7. Hester, 46 — The ropewalk wheel

First step — Ask Elowen for the worn rope sample Hester brought into the chandlery when she first arrived.
Hester — “My father laid that. He always left enough at the end to see the twist.”
Second step — Bring hemp from Gullhaven and a smooth hardwood offcut from the Driftwood Key workshop.
Hester — “That wood will do for the guide. I can feel where it wants the groove.”
Third step — Turn the ropewalk wheel while Hester lays a new line at her workbench.
Hester — “Keep it going just like that. I used to have to stand on a box to reach.”
Reward — A hemp mooring line laid and spliced by Hester.
Closing line — “Use it on a berth you like. I’d rather it wore out there.”

8. Iwan, 29 — The light from the jetty

First step — Speak to Kitto in Gullhaven and borrow a clean lamp chimney for the Lantern Cays light.
Iwan — “Ada used to hold the glass up to the door. She could find a smudge I’d missed all morning.”
Second step — Sail to the Lantern Cays with Iwan and help him fit the glass and fill the lamp.
Iwan — “There’s the wick sitting level. I still look for her hand coming over mine to straighten it.”
Third step — At dusk, walk down to the jetty with Iwan and watch the light across the water.
Iwan — “It reaches the last board. She always made me go right to the end to be sure.”
Reward — A hooded oil lamp with a bracket for your landing.
Closing line — “I’ll come back and clean it again when it needs doing.”

9. Nell, 52 — Everyone across

First step — Fetch a worn ferry tally board from the Gullhaven harbour office.
Nell — “I wrote the names down after they were ashore. Going across, I always counted on the rail.”
Second step — Take Nell to test the Driftwood Key landing on the flood and fit a lower handhold where she marks the post.
Nell — “That’s where I’d put my hand with a child ahead of me.”
Third step — Bring a group of visitors from Gullhaven and help Nell see them off the boat.
Nell — “That’s everyone. I counted again when their feet were on the boards.”
Reward — A removable boarding rail made to fit your boat.
Closing line — “Come back at a lower tide sometime. I like to know a landing both ways.”

10. Tilda, 41 — Under the kitchen window

First step — Visit Mrs Penhale’s smokery in Gullhaven and collect a rack hook Tilda’s sister left there for her.
Tilda — “She bent the end like that so I could lift it with a cloth over my hand.”
Second step — Catch mullet and bring dry smoking wood to Tilda on Driftwood Key.
Tilda — “Set them on that board. I’ll hang them the way we did under the window.”
Third step — Help Tilda fit a rain board above the racks and bring the first smoked fish to the campfire.
Tilda — “Try the piece from the end. My sister always took that one before I could.”
Reward — Tilda’s recipe for smoked mullet and breadfruit.
Closing line — “I’ll wrap a piece for my sister. She’ll know the rack by the mark it left.”

11. Peter, 62 — The folded sack

First step — Fish with Peter from the end of the Gullhaven quay and bring in a snapper.
Peter — “The bottom feels just the same. I thought I might have remembered it deeper.”
Second step — Bring a dry sack and cork floats from Gullhaven to Peter’s bench on Driftwood Key.
Peter — “Fold the sack over once more. That’s how I used to have it under me.”
Third step — Help Peter set a low seat at the landing, then mend the loose meshes in his short net.
Peter — “That’s better. I can reach the bottom of the net without getting down on my knees.”
Reward — Peter teaches you to replace a torn mesh without tightening the ones around it.
Closing line — “Sit here next time you come past. The other end of the bench is dry.”

12. Rosa, 35 — The bottom hoop

First step — Ask Elowen for the old water cask that leaked outside the chandlery and bring it to Rosa.
Rosa — “There’s the wet line at the foot. My first one left just that mark on the yard.”
Second step — Bring a sound oak stave and an iron hoop from Gullhaven.
Rosa — “The stave sits close. Now leave me room to drive the hoop down.”
Third step — Fill the repaired cask at the rain store on Driftwood Key and wait while Rosa checks the boards beneath it.
Rosa — “Still dry. You can tip the rest in now.”
Reward — A deck water cask with a cradle made to fit it.
Closing line — “I’ll still look underneath it tomorrow. I like seeing dry boards.”
Part C. Life on Driftwood Key

1. Hedra

Job — Sailmaker. She can cut and mend canvas, and the island has room to spread a sail flat.
Morning — “Leave the sail here. The bench has dried.”
Evening — “I’ll do the corner while I can still see the red.”
Rain — “Hang that wet canvas loose under the eaves.”
Storm — “Leave the spare cloth rolled. Help me tie the shutters.”
Homecoming — “Let me look where the sail’s been rubbing on the stay.”
Rescued animal — “I’ve a clean length of canvas if the carer needs shade.”
Campfire — “I can tell which sail is yours when the light catches that corner.”
Closest to Cadan — “He taught me to wax the thread. He still uses the same scrap when he shows people.”

2. Agnes

Job — Basket maker. Years of carrying spare clothes and ferry stores taught her which baskets hold up in damp weather.
Morning — “The cane’s ready to bend. I left it soaking overnight.”
Evening — “Take the basket by the rim. The handle can set till morning.”
Rain — “Bring the spare socks in off the line.”
Storm — “Put the light baskets inside the heavy ones. They’ll stay put that way.”
Homecoming — “Sit here and change your socks before you tell me about it.”
Rescued animal — “I’ll leave a clean cloth by the pen. The carer can take it when they’re ready.”
Campfire — “The children used to put their dry socks on before the boat had stopped.”
Closest to Nell — “Nell waits for the last foot on the boards. I like that in a ferry hand.”

3. Bram

Job — Ferry hand. He knows how to bring a loaded sailing boat alongside without shifting the cargo.
Morning — “I’ll leave when the flood reaches the lower steps.”
Evening — “The flour’s ashore. You can take the cover off now.”
Rain — “Climb aboard under the awning. I’ll bring the bag.”
Storm — “I’ve moved the ferry to the inside berth. Take the other line up with you.”
Homecoming — “I saw you come round the point. You chose a good angle.”
Rescued animal — “I’ll clear the landing. Give the carer room to come down.”
Campfire — “With the wind where it was this morning, you could bring the flour boat in under sail.”
Closest to Maud — “She can tell if a sack’s been damp by the feel of the flour. I’d sooner she checked than guessed.”

4. Maud

Job — Cook. She brings her old bread tins and knows how to feed people who come ashore at different hours.
Morning — “The small loaves are out. The large ones need a little longer.”
Evening — “There’s bread under the cloth. Cut what you want.”
Rain — “Wipe your boots outside. You can eat by the oven.”
Storm — “The bread’s done. I’ll shut the stove down while we see how hard it blows.”
Homecoming — “I left a loaf whole for you. It’s still warm at the middle.”
Rescued animal — “I’ll put clean water by the door for the carer.”
Campfire — “The old tins are back on the shelf. I still reach for them first.”
Closest to Tilda — “She’ll bring the fish through when the bread’s cool enough to slice.”

5. Ansel

Job — Gardener. He likes work with the shore in sight and knows where to find damp ground for seedlings.
Morning — “There’s fresh mint by the path. Take from the outside.”
Evening — “I’ll water the far bed once the sun’s off it.”
Rain — “The seedlings needed this. I can leave the watering can where it is.”
Storm — “I’ve brought the young plants inside. The big ones will have to take it.”
Homecoming — “I watched from the beds until I could see which boat it was.”
Rescued animal — “I’ll keep people on this side of the path while it settles.”
Campfire — “I can still see where the sand goes dark out there. It looked a little nearer from the boat.”
Closest to Peter — “Peter can sit beside you for a whole tide without asking why you’ve gone quiet.”

6. Cadan

Job — Boatwright. He can fit planks and patches, and likes to see a repair come back sound.
Morning — “Bring the boat up before the water leaves the slip.”
Evening — “Leave the clamps where they are. We’ll take them off with daylight.”
Rain — “The bench is dry at this end. Put your wet tools at the other.”
Storm — “I’ve put wedges under the blocks. Check the boat hasn’t shifted against them.”
Homecoming — “Was the floor dry under the stern seat? I’ll have a look once you’ve eaten.”
Rescued animal — “Tell the carer I can mend the pen gate before dark.”
Campfire — “The broom was the first thing I knew how to use properly in that loft.”
Closest to Hedra — “She turns a corner on the cloth without stopping her stitch now. I still watch her do it.”

7. Hester

Job — Ropemaker. She learnt to lay an even rope at the mainland ropewalk and can tell when a splice will wear badly.
Morning — “Mind the loose fibre by the wheel. I’ve just combed it out.”
Evening — “Hang the line straight. We’ll coil it when it’s dry.”
Rain — “Bring the hemp in. The rope can wait.”
Storm — “Use the spare line by the door. There’s an eye already in it.”
Homecoming — “Lay your mooring line on the bench when you’re done with it. I’ll look for chafe.”
Rescued animal — “Put the cut rope here. I’ll coil it so it can’t catch anything else.”
Campfire — “My father could hear when I was turning the wheel too fast. He never had to look up.”
Closest to Rosa — “Rosa leaves me the straight offcuts. She knows which ones will take a groove.”

8. Iwan

Job — Lookout. Years of checking where a lamp could be seen taught him to watch the channels as the light changes.
Morning — “The far water’s clear. I can see past the Lantern Cays.”
Evening — “The landing lamp’s lit. I’ll go down and see how it looks from the steps.”
Rain — “I’ve lost Whalebone in the rain. The near channel’s still clear.”
Storm — “I’m coming down from the tower. I can watch the landing from the shed.”
Homecoming — “I saw your sail before I saw the hull. The lamp’s turned your way.”
Rescued animal — “I’ll take the upper path and keep the landing quiet.”
Campfire — “Ada always waited for me to come back from the jetty before she put the kettle on.”
Closest to Agnes — “Agnes leaves dry socks by the step. She never waits to see who needed them.”

9. Nell

Job — Landing keeper. Years on a tidal ferry taught her where people reach for support when a boat moves beneath them.
Morning — “Use the low handhold. There’s still water over the bottom step.”
Evening — “That line can stay on the near ring. I’ve checked it for chafe.”
Rain — “Put your whole foot on the dry edge of the step.”
Storm — “Come up the inner side. Leave the outer boards clear.”
Homecoming — “Take my hand when the boat comes level. The luggage can wait.”
Rescued animal — “Bring the box up first. I’ll hold the boat against the landing.”
Campfire — “I still count when people get up to leave. It’s a hard habit to put down.”
Closest to Bram — “Bram knows how a boat moves on the flood. He listens when I tell him where the steps are.”

10. Tilda

Job — Smokehouse keeper. She knows how to prepare a catch for the rack and keep a low fire through changing weather.
Morning — “Bring the fish now if they’re dressed. The fire’s ready.”
Evening — “Take the fish from the edge first. Those pieces have had enough.”
Rain — “Leave the fuel box shut. I’ve dry wood under the bench.”
Storm — “I’m letting the fire go down. Put the racks in the covered store.”
Homecoming — “I’ve smoked fish put by. You needn’t start dressing the new catch tonight.”
Rescued animal — “I’ll keep the smokehouse door shut while the carer brings it past.”
Campfire — “My sister used to tap the kitchen glass when she wanted me to come in and eat.”
Closest to Maud — “Maud leaves bread cooling under a cloth. I leave fish on the other end of the table.”

11. Peter

Job — Net mender. He knows how a net sits in the water and can find a torn mesh by the pull around it.
Morning — “Spread the net where the light falls across it.”
Evening — “Mark the hole with a loose bit of twine. I’ll find it tomorrow.”
Rain — “Sit under the roof if you’re waiting. The net can drip out there.”
Storm — “Bring the drying net down. It’ll take the rack with it if we leave it up.”
Homecoming — “Leave the net on my bench in the morning. You’ve done enough tonight.”
Rescued animal — “Show me the mesh that caught it. I’ll make sure none of it goes back in.”
Campfire — “The old quay was colder than this bench. I never noticed until I stood up.”
Closest to Ansel — “He knows when a float’s moving with the tide and when there’s a fish on it.”

12. Rosa

Job — Cooper. She makes sound casks for the island and recognizes a loose hoop before it costs anyone their drinking water.
Morning — “Fill the new cask partway. The wood’s had a dry night.”
Evening — “The floor’s still dry under that barrel. You can lash it aboard tomorrow.”
Rain — “Set the empty cask under the gutter while the water’s running clear.”
Storm — “Lay the loose barrels on their sides and wedge them before they roll.”
Homecoming — “Put your cask on the bench when it’s empty. I’ll check the hoop by the tap.”
Rescued animal — “There’s clean water in the small cask if the carer calls for it.”
Campfire — “My first barrel left a wet patch in the yard shaped like a boot. I looked for it again the next morning.”
Closest to Hester — “Hester makes a lashing that holds a cask still without biting into the wood.”

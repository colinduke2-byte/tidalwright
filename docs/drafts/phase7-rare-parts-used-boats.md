# Phase 7 draft: rare parts, second-hand boats and wreck parts

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet. Goes with the Phase 7
"rare parts from wrecks, contests and reputation, second-hand boats" items and parts2.js (whose rare levels are never sold).

## Lead's check and build notes
- People all exist: Piran is the shipwright (town.js); Bram, Iwan, Peter, Hester and Rosa are villagers
  (people-data.js), so a used boat can be a villager's old boat, sold when they move to the Key.
- Effects are small (5 to 15%), each with a trade-off, as asked. Four overlap parts2.js parts (storm sails, chart table,
  bait tank, fighting chair): build those as each part's rare level, the way parts2 already makes the chair a contest
  prize. The rest are new rare parts for the existing slots.
- Not yet modelled: hull fouling (the copper sheathing's effect), anchor creep by bottom type, lamp oil, crew effort,
  seam tear growth. Either add these as small systems or re-express the effect in terms the game has (speed, leeway,
  haul time, catch freshness, fatigue).
- The six wrecks are new names; the game's wrecks are in wrecks.js. Place them at the stated depths near the named
  islands, or map each part onto an existing wreck if the seafloor has no room.
- Three Tavari parts match Gullhaven gear and look different, so the found story's craft can be used, not just read.
  A Tavari part stays the player's (Morwenna checks wreck finds are clear to keep).
- Fit lists use the 12-boat fleet; the racing yacht, junk and ketch are included where a real boat of that kind would carry it.

## 1. Rare parts
| Part | Slot | Found | Effect | Trade-off | Fits |
|---|---|---|---|---|---|
| Overlapped copper sheathing | Hull | Sheets and a fastening pattern on the schooner wreck White Wake | 12% less fouling per day afloat | Damaged sheets cost 10% more to patch | Cutter, smack, lugger, schooner, three-master, junk, ketch |
| Deep keel shoe | Hull | Whalebone boatyard reward (timber and landing repairs) | 8% less leeway close-hauled | 10% more draught | Sloop, cutter, ketch |
| Tavari stone anchor | Deck | Under the Tavari fishing boat Reed Eye | 10% less anchor creep on coarse sand (as the Gullhaven sand anchor) | 15% slower to haul; no extra hold on smooth rock | Dinghy, skiff, sloop |
| Tavari woven sail patch | Rig | A clay tablet of the weave from the Tavari stores boat Salt Basket | 10% less tear growth at a mended seam (as the loft patch) | 10% slower to stitch; leaves a pale square | All twelve under sail |
| Balanced wind vane | Rig | Linkage and a brass weight from the cutter wreck Saltern | 10% less steering error in a steady breeze | 10% slower to settle after a reset | Sloop, cutter, schooner, yacht, ketch |
| Stout storm trysail | Rig | Lantern Cays reward for supplying the light through the storm months | 12% less peak rig load in heavy gusts | 15% slower in moderate wind while set | Sloop, cutter, schooner, yacht, ketch |
| Long-arm hand winch | Deck | Drum, pawl and handle from the pearl lugger White Thread | 12% less crew effort on a steady haul | 10% slower to bring in the same line | Smack, lugger, schooner, three-master, junk, ketch |
| Clipped chart board | Cabin | Brass clips from Saltern, fitted to a new board | 10% faster course plotting | 5% of the cabin's dry stowage | Cutter, schooner, three-master, yacht, junk, ketch |
| Hooded cabin lamp | Cabin | Gullhaven reward for the harbour office's evening deliveries | 10% less oil per hour | Lights 15% less of the cabin | Smack, schooner, three-master, junk, ketch |
| Flow-through bait well | Work | Grating and inlet from the smack Brine Jar | Live bait lasts 12% longer while moving in clean water | 10% of the working hold; no gain at rest | Smack, lugger, ketch |
| Swivelling fighting chair | Work | Contest prize for the biggest fish released alive | 12% less angler fatigue while seated | 10% slower to change sides | Smack, lugger, schooner, catamaran, ketch |
| Tavari bone line guide | Work | Two bone guides in the tackle jar on Salt Basket | 10% less handline wear at the rail (as a metal guide) | 10% slower to rethread | Dinghy, skiff, sloop, cutter, smack, lugger |

Histories (one line each, for the part's card):
- Copper sheathing: the White Wake carried spare sheets flat under her cabin floor.
- Keel shoe: the Whalebone boatwright drew it after watching the fishing boats slide sideways on the windward run home.
- Stone anchor: an old rope groove shows where the crew lashed the line through the stone.
- Sail patch: the Tavari marked the weave's direction on the tablet so a hand on watch could lay the patch straight.
- Wind vane: Saltern's skipper filed the weight until the vane moved in the evening breeze off Palm Ring.
- Storm trysail: the keeper kept it rolled beneath the oil bench for the supply boat's rough crossings.
- Hand winch: the pearl crew fitted the longer handle when the winch began seeing more work than their oars.
- Chart board: Saltern's skipper fitted clips at both ends after a wet chart slid under the stove.
- Cabin lamp: Kitto bent the hood to keep the lamp out of the helmsman's eyes when the hatch was open.
- Bait well: Brine Jar's crew widened the grating after weed stopped the old inlet on the run home.
- Fighting chair: Demelza had the stop fitted after the first chair swung the rod against the rail.
- Bone guide: grooves on the outer faces show the guides were turned over and used again.

## 2. Second-hand boats (Piran's yard)
| Boat | Previous owner | Price | Wear and repair | Carries | Quirk | Piran says |
|---|---|---|---|---|---|---|
| Bracken, skiff | Demelza | 65% | Starboard oarlock worn oval: 7% to refit | Tavari stone anchor | The port thwart takes a sideways seat with a handline | "She spent most mornings on the flats, and Demelza always pulled the starboard oar a little harder." |
| Low Water, sloop | Bram | 78% | Tiller pin rattles: 6% to re-bush | Deep keel shoe | A pale square under the forward bench from a flour sack | "Bram used to bring her in with the sacks still stacked, so I know what those deck boards have carried." |
| North Window, cutter | Iwan | 84% | Mainsail seam worn by the reef points: 8% to restitch | Clipped chart board | A narrow pane above the table lets in a strip of daylight | "Iwan fitted that pane so he could read a bearing without lighting the cabin lamp." |
| Ash Spoon, fishing smack | Peter | 72% | Bait-well grate warped: 9% to replace | Flow-through bait well | The old well cover doubles as a low seat | "Peter could tell the grate was lifting by the sound it made under his boots." |
| Short Stitch, pearl lugger | Hester | 76% | Winch pawl rounded: 8% to replace | Long-arm hand winch | A rope grip Hester laid herself on the handle | "She came into Gullhaven with a plain handle and left with that grip before the tide turned." |
| Evening Rill, expedition ketch | Rosa | 88% | Companionway seal tired, cask cradle loose: 6% | Stout storm trysail | A thumb groove worn into one corner of the hatch | "Rosa brought her in for the loose cask before it had done any harm to the boards." |

Prices and repairs are shares of the same boat new. Repairs are charged separately; sound fittings stay aboard.

## 3. Wrecks to dive
| Wreck | Depth and place | What she was | Raise |
|---|---|---|---|
| White Wake | 18 m, off Whalebone | A copper-sheathed coastal schooner that struck the outer reef | The spare sheathing bundle, a carpenter's rule, a tally slate with the last load marked |
| Reed Eye | 7 m, inside Palm Ring | A Tavari fishing boat on sand below a drowned quay, an eye still on her bow | The stone anchor, a jar of clay net weights |
| Salt Basket | 10 m, off the old Palm Ring landing | A Tavari stores boat settled against a low wall | The sail repair tablet, the tackle jar with the bone guides; a broken quern beside the cargo |
| Saltern | 14 m, below the Lantern Cays | A light supply cutter that lost her rudder in a blow | The vane linkage and weight, the brass chart clips, a capped oil flask |
| White Thread | 16 m, off Emberpeak | A pearl lugger that flooded through an opened seam | The winch drum, pawl and handle; a brass measure and a coil of line from the deck locker |
| Brine Jar | 11 m, outside the Tangle Isles | A fishing smack caught broadside on a bar | The bait-well grating and inlet; a net needle and a marked float |

## 4. Townsfolk
- Morwenna: "Put the asking price and the repair bill on the same line before you decide."
- Morwenna: "Bring the wreck's name with the fitting, so I can tell you whether it's clear to keep."
- Old Tam: "Look beneath the floorboards after the boat's been afloat a while, as fresh paint won't show you a slow leak."
- Old Tam: "A stone anchor can look sound after its rope has gone, so have the hole checked before you trust it."
- Demelza: "Try the old bait well with the boat moving, when you can see whether the water passes through."
- Demelza: "Sit in the chair before you buy it and see if your rod clears the rail on both sides."

## Sources
USS Constitution Museum (copper sheathing); Maritime and Coastguard Agency sailing-vessel guidance; Maritime
Archaeology Trust (stone anchors); National Historic Ships (vessel fittings); Practical Boat Owner (wind-vane steering);
World Sailing offshore special regulations (storm sails); FAO (well boats).

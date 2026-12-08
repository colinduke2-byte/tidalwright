# Phase 7 draft: the island trade economy

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet. Goes with
docs/drafts/phase7-traders.md (the trading ships) and the Phase 7 markets item in docs/ROADMAP.md.

## Lead's check and build notes
- Names: GPT reused people from earlier drafts, which keeps the world consistent: Ada Marrow is the Lantern Cays keeper
  (lighthouse.js); Tilda and Maud are Driftwood Key villagers (people-data.js); Endellion, Osei Grant and Salome King are
  from the settlers draft; Awa Diop, Rafael Soto and Femi Adebayo from the traders draft.
- Edits made: "Inés Vidal" is Lucía Vidal (the traders draft's rename: events.js has Ines Calder). "Marta James" is
  Delphine James (events.js has Marta Hale). The "ash oar blank" is a white cedar oar blank (no ash in the islands).
- Regional facts are sound: Grenada's nutmeg, cacao and spices; Dominica's limes and coffee; salt ponds in the Virgin
  Islands and the Turks-style cays; coir rope from coconut husk; Choiseul pottery and basketry in Saint Lucia;
  Carriacou boatbuilding; Barbados Blackbelly sheep; cocoa tea in Saint Lucia. No alcohol and no tobacco, as asked.
- The two worked examples add up: the fair run makes 24 coins (96 in, 60 salt, 12 provisions); the flooded run
  takes 234 for 24 sacks (6 x 16, 6 x 11, 12 x 6) and loses 18 against 252 spent.
- Prices sit on the existing scale (a common fish about 20). Tune them in tests/econ/econ-test.mjs against the
  progression targets (hour 20 income is already above target, so trade margins should stay modest: the profit is in
  hold size and route choice, not a single good).
- Salvaged metal comes only from working wrecks cleared by the harbour office; Tavari finds never go on sale.
- "Whalebone sheep" exist in the game already; the sheepskin good fits.
- Spoilage reuses the catch freshness timers (cooking.js); "Never" means untracked.

## 1. Trade goods
Prices are coins per parcel. Weight class covers the whole parcel with its container.

| Good and parcel | Made at | Wanted at | Price | Spoils | Weight |
|---|---|---|---|---|---|
| Fresh reef fish, one fish | Driftwood Key | Gullhaven, Emberpeak | 20 | Hours | Light |
| Smoked mullet, wrapped portion | Driftwood Key | Gullhaven, Lantern Cays, Whalebone | 30 | Days | Light |
| Salt fish, dry bundle | Lantern Cays | Emberpeak, Tangle Isles, Gullhaven | 28 | Weeks | Medium |
| Breadfruit, small basket | Driftwood Key | Gullhaven, Lantern Cays, Whalebone | 16 | Days | Medium |
| Mangoes, small basket | Driftwood Key | Gullhaven, Lantern Cays | 18 | Days | Medium |
| Limes, small basket | Emberpeak | Gullhaven, Driftwood Key, Whalebone | 16 | Weeks | Medium |
| Fresh ginger, wrapped bundle | Emberpeak | Gullhaven, Driftwood Key | 17 | Days | Light |
| Dried coffee beans, small sack | Emberpeak | Gullhaven, Whalebone | 42 | Never | Medium |
| Whole nutmeg, cloth pouch | Emberpeak | Gullhaven, Driftwood Key | 38 | Never | Light |
| Dried cacao beans, small sack | Emberpeak | Gullhaven, Driftwood Key | 36 | Never | Medium |
| Whole coconuts, tied bundle | Palm Ring | Gullhaven, Whalebone, Lantern Cays | 15 | Weeks | Medium |
| Fresh coconut water, stoppered jug | Palm Ring | Gullhaven, Driftwood Key | 14 | Hours | Medium |
| Cocoa tea, lidded jug | Gullhaven | Driftwood Key, Lantern Cays | 18 | Hours | Medium |
| Coarse sea salt, small sack | Lantern Cays | Driftwood Key, Emberpeak, Tangle Isles | 10 | Never | Heavy |
| Coir rope, coil | Palm Ring | Gullhaven, Tangle Isles, Driftwood Key | 27 | Never | Medium |
| Woven reed baskets, nested pair | Tangle Isles | Palm Ring, Emberpeak, Gullhaven | 21 | Never | Light |
| Seasoned planks, strapped bundle | Whalebone | Driftwood Key, Gullhaven, Tangle Isles | 44 | Never | Heavy |
| Sailcloth, cut length | Gullhaven | Whalebone, Driftwood Key, Emberpeak | 38 | Never | Medium |
| Salvaged bronze pins, sorted pouch | Whalebone | Gullhaven, Driftwood Key | 32 | Never | Medium |
| Handled adze, one tool | Gullhaven | Driftwood Key, Whalebone, Tangle Isles | 54 | Never | Medium |
| Earthenware cooking pot, straw-wrapped | Gullhaven | Palm Ring, Driftwood Key, Lantern Cays | 32 | Never | Medium |
| Dried fever grass, apothecary bundle | Driftwood Key | Gullhaven, Whalebone | 16 | Weeks | Light |
| Tanned sheepskin, rolled hide | Whalebone | Gullhaven, Driftwood Key | 34 | Never | Medium |
| Salvaged copper sheathing, flat bundle | Whalebone | Gullhaven, Driftwood Key | 60 | Never | Heavy |

## 2. Price rules
1. Supply: each market wants a set number of parcels at its best price. A big sale steps down through lower offers as the shelves fill. Show the price for each part of the load before the player agrees. Selling in small batches draws on the same demand.
2. Season: real harvest and landing volumes in the game move prices. A full mango harvest lowers the Driftwood Key price; early in the dry months the Lantern Cays build salt stocks if the pans have had dry weather.
3. After a storm: demand rises only where the storm did damage. A broken landing needs planks and pins; a village that missed its supply boat pays more for salt fish. Damaged berths close until they can take boats again.
4. Festivals: cooks post bigger orders for fruit, fish and drink in the days before the feast, with quantities on the board. Once the kitchens have enough, the extra demand ends.

Fair run: six sacks of salt at the Lantern Cays for 10 each; Driftwood Key takes all six at 16. In 96, out 60 for salt and 12 for provisions: 24 profit.
Flooded market: the same market with 24 sacks. 16 each for the first six, 11 for the next six, 6 for the last twelve: 234 in, against 240 for salt and 12 for provisions, an 18 loss. The clerk shows the total before you sell, so you can keep the surplus for another port.

## 3. Island requests (each pays coins plus the extra)
| Posted by | Order | Extra |
|---|---|---|
| Morwenna, Gullhaven | Two bundles of seasoned planks by Friday's ebb for the loose quay boards | Use of the inner unloading berth while the work lasts |
| Endellion, Gullhaven | A basket of limes before Saturday's market supper | A lidded earthenware pot |
| Tilda, Driftwood Key | Six sacks of coarse salt before the next dawn mullet landing | Her recipe for smoked mullet and breadfruit |
| Maud, Driftwood Key | A sack of cacao beans by Sunday morning for the garden supper | Her cocoa tea recipe |
| Lucía Vidal, Palm Ring | Two straw-wrapped cooking pots by the next market morning | A bundle of coconuts packed for sea |
| Delphine James, Palm Ring | Two coils of coir rope at the inner landing before the next spring tide | Palm mats for lining the hold |
| Ada Marrow, Lantern Cays | A dry length of sailcloth before Thursday evening for the keeper's rain awning | A hooded oil lantern |
| Awa Diop, Lantern Cays | Two baskets of breadfruit before the salt crews finish on Saturday | A sack of salt kept dry for the return run |
| Rafael Soto, Tangle Isles | A pouch of sorted bronze pins before Friday's low tide for the boardwalk | A nested pair of reed baskets |
| Osei Grant, Tangle Isles | A handled adze before Wednesday evening for a new landing post | A short mooring line with a spliced eye |
| Femi Adebayo, Whalebone | A length of sailcloth by the next calm morning to patch the lugger's sail | A white cedar oar blank |
| Salome King, Emberpeak | Two cooking pots before the first-rain supper on Sunday | A tray of chilli seedlings for Driftwood Key |

## 4. Trade routes
| Route | Cargo | Best boat | Weather risk | Why sail it |
|---|---|---|---|---|
| Salt for fish | Lantern Cays to Driftwood Key with salt, back with smoked mullet | Sloop or cutter | Swell makes the cays' shallow approach awkward even when home is calm | The smokehouse buys salt in steady lots; the return fish takes little room |
| Coffee and canvas | Emberpeak to Gullhaven with coffee and nutmeg, back with sailcloth and tools | Cutter or ketch | Gusts off Emberpeak's slopes; rain spoils an exposed sack of beans | Spices take little room, leaving space for dearer repair goods |
| Pots for palms | Gullhaven to Palm Ring with pots, back with coconuts and coir rope | Shallow-draught sloop | Swell on the outer bar; the flow through the cut delays the landing | Pots pay well when the landing is short; neither return good needs a rush |
| Pins for baskets | Whalebone to the Tangle Isles with pins and planks, back with baskets | Cutter with a tender, or a skiff for pins alone | Windward chop on the open leg; branches in the mangrove cut after rain | A repair order pays for the heavy outward load; baskets ride light home |
| The morning fish run | Driftwood Key to Gullhaven with fresh fish and mangoes | Skiff or sloop | A squall or slow crossing lands you after the market has filled | A small hold fills a cook's order; an early landing earns the fresh price |
| Timber and copper | Whalebone to Gullhaven with planks and cleared salvage, back with sailcloth and pots | Schooner, junk or ketch | A loaded boat needs a settled window; lash the cargo low | One crossing fills a dockyard order and brings back stores: the hold matters |

## 5. Rules for fair trading
1. Price the whole load: buy, stow and sell by parcel or by hold, with the full load quoted, so hold size and route matter more than clicks.
2. Keep small boats useful: fresh-food orders, shallow landings and small high-value parcels; the best bulk rates only where an order needs a big hold.
3. Demand recovers through use: a smokehouse works through salt, a cook through fruit, so a favourite good earns its best price again once the island needs it.
4. Show the risks at purchase: hold capacity, the time fresh cargo has left, the last confirmed offer with the day it was posted.
5. Ordered cargo has a firm buyer: the quantity and payment are held until the deadline. Speculation can pay more; a booked delivery is reliable.

## Sources (regional basis)
FAO (Caribbean fish markets, salted and dried fish, Dominica crops, coconut guide and foods, coir); Caribbean fish
processing manual; Grenada agricultural statistics and spice production; Dominica lime trade history; Saint Lucia
cocoa tea and Choiseul crafts; British Virgin Islands salt ponds; UNESCO on Grenadian wooden boatbuilding; Antigua
naval dockyard; bronze fastenings archaeology; Carriacou and Petite Martinique boatbuilding; Trinidad and Tobago flora
(fever grass); Barbados Blackbelly sheep; St Eustatius maritime archaeology.

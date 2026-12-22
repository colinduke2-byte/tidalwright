# What each building step gives the player today, and what would make each step worth having

Read from the code on 22 December 2026 (branch wip/duet-dw-g). "Reads" means a file other than home.js asks for the number. Nothing here is built; it is a plan to choose from.

## In short
- Steps with a real benefit now: house 1 to 3, workshop 1 to 3, jetty 1 to 3, garden 1 to 3, aquarium 1 to 3, trophy wall 1 to 3, lookout 1 to 3.
- Steps with none beyond looks and a villager's place to work: smokehouse 2 and 3, boat shed 1 to 3, care pen 2 and 3, ice house 1 to 3, net loft 1 to 3.
- CAPACITY numbers that nothing in play reads: smokehouse racks, workshop benches, boatshed boats and dryDock, garden beds, aquarium pools, care pen animals and swimmers, icehouse iceKg, netloft nets, docks berths.
- The building panel still prints most of those ("120 kg of fish on ice", "2 nets on the racks"), so a player is told of something that is not there. That is the strongest reason to give them an effect.
- Villagers' jobs (JOBS slots) only limit how many villagers may take a job and where they stand. No job produces anything.

## One line per building
| Building | Step 1 today | Step 2 today | Step 3 today | Recommended, with machinery that exists |
|---|---|---|---|---|
| House | Your bed (sleep from 18:00), the home kitchen at the fire, the settlers' board, and it opens nine other buildings | 1 spare bed for a rescued villager | 3 spare beds | Works. If more is wanted: a meal cooked at home holds its good effect longer at steps 2 and 3 (cooking.js buff minutes). |
| Smokehouse | Smoking and drying fish at home; Dorcas the curer can settle (3 salt each morning she works) | Nothing new | Nothing new, 2 keeper places | Racks as the limit of a slow batch is new play. Cheaper: step 2 and 3 raise what smoking is worth or how long smoked fish keeps (cooking.js preserve.smoke: twice the price, 28 days). |
| Workshop | Bench, 12 recipes (lures, flies, nets, cane trap); Merrick the smith can settle | 7 more recipes (pots, spear tip, lift bag, two lamps, ash net) | Last 3 recipes (slip tip, two best lamps) | Works, and it opens most other buildings' steps. Benches 1, 2, 3 is only a number in the panel. |
| Boat shed | Sennen can settle (40 % off hull patches). Nothing for your boat | Nothing new | Nothing new, 2 boatwright places | The best gap to fill, as it is the dearest building (27,500 coins). Hull wear exists (shipyard.js upkeep): boat moored on the Key overnight loses some hull wear at step 1, more at step 2, and all of the hull's and some of the sails' at step 3. |
| Jetty | A 12 m jetty with two berth sides that docking.js moors to; Jonah can settle | 26 m, deeper water, so bigger boats can lie there | 34 m and a third berth across the end | Works. The panel's berth count is not read; docking works from the jetty's shape. |
| Garden | 4 crops, picked at the gate into the pantry; Salome can settle | 4 more crops | 3 fruits | Works. Beds 4, 4, 4 is only a number. |
| Aquarium | Tank for 4 fish; visitors leave coins by day | 10 fish | 20 fish | Works (the tank itself allows 24). Pools 1, 2, 3 is only a number. |
| Care pen | Where hurt animals are brought and released, any number, seal included | Nothing new | Nothing new, 2 carer places | Use the numbers it has: animals 1, 3, 6 as places in the pen, and swimmers (seal) only from step 3, but that takes something away from old saves. Gentler: a shorter stay at steps 2 and 3 (wildlife.js careStage days). |
| Trophy wall | 1 mount with its plaque | 4 mounts | 8 mounts | Works: the fish on the wall are your own records. |
| Lookout | Sails, bait balls and weather reported within 2.5 km | 4 km | 6 km | Works, but only in its panel. Step 3's lamp could mark what it sees on the chart for the day (map.js places). |
| Ice house | Nothing | Nothing | Nothing | Ice exists as an ingredient sold only at Gullhaven (cooking.js pantry id ice, one per 5 kg of fish). Give ice each morning into the pantry, as the garden gives herbs: 2, 5 and 10 a day. Smallest change of all with the clearest use. |
| Net loft | Nothing | Nothing | Nothing | Pots you may own is fixed at 4 (activities.js potMax). Raise it by the step: 5, 6, 8. Second choice: twine each morning for the bench (crafting.js thread). |

## If only three are done
1. Ice house: ice each morning. It copies the garden's daily growth and pick, needs no new screen.
2. Boat shed: wear comes off a boat moored at the Key overnight. It uses saved numbers the shipyard already has.
3. Net loft: more pots. One limit read from the step.

Each of these changes play, so each needs Colin's yes, and the panel lines would want new wording.

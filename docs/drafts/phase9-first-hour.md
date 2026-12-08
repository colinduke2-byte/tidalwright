# Phase 9 draft: the first hour and the tutorial

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet. The in-game help
(tips.js, the morning tip cards, the docking "Slow down to moor" hint) is the start of this.

## Lead's check and build notes
- Keys: the brief gave GPT a simplified key list, and some differ from the game (the rod is key 2; the Controls card in
  the pause menu, menu.js CONTROLS, is the truth). Rule 5 below already says every prompt uses the player's current
  binding: build the prompts from the Controls table, never from this draft's letters.
- The coin path balances: 25 purse + 20 mullet + 20 research - 35 rod holder - 30 sheet block = 0, so the skip option
  gives the same end state (both parts owned, 0 coins).
- "Small bream" is not in the species list; use a common shallow fish the game has (a French grunt or a yellowtail snapper; the white grunt and lane snapper are not in the game yet).
- Dr Quayle's pronoun is not fixed anywhere in the game text yet; GPT used "she". Decide once and record it in
  docs/WRITING.md before any of this ships.
- Every beat waits for the player and counts an action done early (rule 8). The struggle hints are one line from the
  nearest character, once, then the game waits: this matches the discover work's style.
- The first evening hands the player three reasons to come back: the landing lamp, Demelza's note about tomorrow's
  flood, and the workbench sketch on the empty plot.

## 1. The first hour (25 beats)
| # | Beat | Where and what | Speaker | Learns | Prompt | Ends when |
|---|---|---|---|---|---|---|
| 1 | Waking on the dock | Driftwood Key; key and purse on a crate | Demelza: "Your key's on the crate beside the painter." | E interacts | Press E to take your boat key. | Key and 25-coin purse taken |
| 2 | Cast off | Aboard; bow line highlighted | Demelza: "Cast off when you're aboard and ready for the helm." | Casting off frees the boat | Press E to cast off. | Line free, at the helm |
| 3 | Find the wind | A practice float; the wind indicator by the bow | Demelza: "Bring the wind round until it's coming across your side." | Reading the wind indicator | Steer until the wind is abeam. | Wind roughly abeam |
| 4 | Sail a reach | Heading for the float | Demelza: "Ease the sheet until the sail draws without flapping." | Trim on a reach | Ease the sail until it fills. | 3 knots on a reach for a few seconds |
| 5 | Tack | A second float upwind | Demelza: "Carry your way through the wind, then let her settle." | Tacking | Steer through the wind to the second float. | Bow through the wind, sail full on the new tack |
| 6 | Drop anchor | A sand patch by the beach steps | Demelza: "Drop it over the sand and give her time to settle." | The anchor holds her for fishing | Drop anchor over the sand. | Anchor down and holding |
| 7 | Take the rod | Boat still | Demelza: "Take the rod now the boat's stopped." | Tool keys | Take the rod. | Rod out |
| 8 | First cast | Small fish over sand; forgiving range | Demelza: "A short cast will reach them from here." | Hold and release to cast | Hold, then release to cast. | Bait in fishable water |
| 9 | First bite | The float twitches, then goes under | Demelza: "Wait for it to go under." | The strike cue | Click when the float goes under. | Hooked |
| 10 | First catch | A small fish pulls, then tires | Demelza: "Give it line while it pulls hard." | Reel when tension eases | Reel while the line slackens. | Fish aboard |
| 11 | Cook the catch | Coals ready at the beach grill | Demelza: "Put your fish on while the coals are hot." | Cooking | Press E at the grill. | Cooked fish collected |
| 12 | Set a course | Demelza hands over a spare mullet on ice to sell | Demelza: "Mark Gullhaven before you take the boat out." | The map and marks | Open the map and mark Gullhaven. | Gullhaven marked |
| 13 | Weigh anchor | At the helm for the crossing | Demelza: "Anchor up before you fill the sail." | Raising the anchor | Raise the anchor. | Anchor aboard, clear of the cove |
| 14 | Slow for the quay | Gullhaven guest berth; Morwenna on the steps | Morwenna: "Ease the sail early. She'll carry on a little." | Losing way before a berth | Ease the sail before the berth. | In mooring range below one knot |
| 15 | Make fast | The guest ring | Morwenna: "That's slow enough. Put a line on the ring." | Mooring | Press E to moor at the ring. | Moored |
| 16 | Sell at the market | The quay fish stall | Morwenna: "The fish stall will give you twenty for the mullet." | Selling | Sell the mullet at the market. | 20 coins paid |
| 17 | Buy the first part | Elowen's counter: a used rod holder | Elowen: "One rod holder, sound socket, thirty-five coins." | Buying a part | Buy the rod holder. | Owned |
| 18 | Fit the part | Piran's fitting board by the sloop | Piran: "Put the holder where you can reach it from the bench." | Slots | Fit the rod holder in a deck slot. | Fitted |
| 19 | Take the camera | Quayle lends a camera; a pelican on a piling | Dr Quayle: "Take the camera. The pelican's still on the post." | The camera tool | Take out the camera. | Camera out |
| 20 | First photograph | The pelican turns | Dr Quayle: "Wait until the bill clears the post." | A clear view is enough | Frame the pelican and click. | Photo with the head visible |
| 21 | First dive | Wading steps; a pale stone below | Dr Quayle: "Go as far as the pale stone and come back." | Diving, and a return point | Dive beside the steps. | Past the stone and back up |
| 22 | Open the journal | The pelican entry is ready | Dr Quayle: "Your pelican's in the journal now." | The journal | Open the journal. | Entry viewed |
| 23 | Hand in the photo | At the railing | Dr Quayle: "The whole bill's there. I can use that." | Research pays | Press E to show Quayle the photo. | 20 coins paid |
| 24 | Check the rig slot | Piran's bench: a spare sheet block | Piran: "Take a look at the block before you pay for it." | Checking a part's fit | Look at the sheet block. | Fit entry viewed |
| 25 | Buy the second part | Piran's starter stock | Piran: "It turns cleanly. Thirty coins and it's yours." | Parts can wait in storage | Buy the sheet block. | Both parts owned |

## 2. When the player struggles (one line, once, then wait)
| Sign | Help | Line |
|---|---|---|
| Steps aboard twice without casting off | Demelza points at the bow line | "Your bow line's still on the ring." |
| Sail flapping for several seconds on a reach | Fine-trim label appears by the helm | "Try a touch of fine trim." |
| Head to wind for 20 s | Demelza points out the drift astern | "Let her drift back and turn the bow aside." |
| Passes the upwind float twice without tacking | Points to open water beyond it | "Give yourself more room before you turn through the wind." |
| Drifts off the sand with the rod out | Points to the bottom marker | "Put the anchor over the pale sand first." |
| Three casts outside fishable water | Points to a nearer ripple | "Try the little ripple beside the boat." |
| Two strikes at the first twitch | Waits through the next nibble | "Let the float go right under." |
| Line near breaking twice | Speaks as tension rises | "Ease off the reel while it's pulling." |
| Passes the berth too fast twice | Morwenna moves to the outer fender | "Ease your sail before you reach my fender." |
| Two photos miss the pelican | Quayle moves to a side with a clear view | "Come beside me. You can see its head from here." |

## 3. Skipping
One choice at the dock: **Skip the first voyage.** The player keeps the sloop and the empty plot, gets the starter
tools and camera, the rod holder fitted, the sheet block in storage, the cooked meal, Gullhaven's berth, market, shops
and research, Gullhaven marked on the map, and the same 0-coin balance as the guided route.

## 4. The first evening
1. A light to come back to: a small oil lamp comes on at the Driftwood Key steps as the beach goes grey. "Moor beside the landing lamp."
2. The first meal ashore: eat by the coals; Demelza's note beside the plate says "Try the sand beyond the reef on tomorrow's flood." "Sit by the coals."
3. Something for tomorrow: a dry plank and a workbench sketch on the empty plot; the journal offers the first workshop job. "Look at the workbench sketch."

## 5. Rules for tutorial text
1. One new key at a time.
2. Every prompt under 12 words.
3. Prompts sit by the object and never cover the sails, bow or horizon.
4. The prompt says what; the character says why.
5. Every prompt shows the player's current key binding.
6. E has one meaning at a time, shown in the prompt.
7. A prompt goes as soon as the player succeeds.
8. An action done before its prompt still counts.
9. Hint after a clear sign of trouble, then leave time to try.
10. Optional controls and longer explanations live in the journal.

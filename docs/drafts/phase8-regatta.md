# Phase 8 draft: regattas at Gullhaven

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet. The racing yacht's
report in docs/BOATS.md has the build note: a new kind in events.js KINDS, scheduled like the fishing contest so co-op
players see the same race, marks round existing islands, timed by the game clock.

## Lead's check and build notes
- Racing rules checked against the World Sailing Racing Rules of Sailing: the 5-4-1-0 start (class flag, P flag, P down
  with a long sound, class flag down) is rule 26; port/starboard, windward/leeward and clear astern are rules 10–12;
  the three-length zone is rule 18; the individual recall (X flag, one sound) is rule 29.1; touching a mark costs a
  one-turn penalty with a tack and a gybe (rules 31 and 44.2). All correct.
- Time-on-time handicaps (corrected = elapsed x rating) are how Caribbean club racing works (CSA). The ratings below
  are GPT's starting values; when built, derive each boat's rating from tests/yard/polars.mjs (average speed over the
  course's points of sail) rather than hard-coding them, and rate a boat by her fitted parts too.
- Edits made: the ghost skipper "Inés Vidal" is renamed Rosamund Quarless (events.js already has Ines Calder, and the
  traders draft has Lucía Vidal). The passage prize "carved ash boat" is now carved mahogany (no ash in the islands).
- Gull and Anchor is the real Gullhaven tavern name. The Coconut landing needs the tender for big boats; the yacht's and
  ketch's tenders are looks-only today, so big boats anchor and swim or row the dinghy in.
- The Inner harbour pull uses the rowing code (rowing.js) with sails stowed; elapsed time only, no handicap.
- Ghost boats copy one habit each; the AI needs only those habits on top of the autopilot's sailing.

## 1. Race courses
Gullhaven runs separate starts for rowing boats, small sailing boats and larger vessels, as Carriacou and Bequia run
their traditional working-boat classes alongside other classes.

| Course | Marks and distance | Best wind | Favours |
|---|---|---|---|
| Quay triangle | Start off the quay, round the headland buoy and the outer harbour buoy, finish off the quay. About 1.2 nm. | Light to moderate easterly: a beat out and a reach back | Dinghies, skiffs and sloops: little speed lost in the close turns |
| Round Driftwood Key | Start off Gullhaven headland, cross to Driftwood Key, leave it to port outside the reef marks, return. About 6 nm. | Steady east-north-easterly: exposed sailing plus lighter air in the lee | Cutters, smacks and luggers: they carry way through chop |
| Whalebone passage | Start off the headland, pass the outer Lantern Cays mark, round the seaward mark off Whalebone, finish at Gullhaven. About 18 nm. | Moderate trades, good visibility, no breaking swell on the course | Schooner, ketch, three-master settle to a steady pace; yacht and catamaran gain on the long reaches |
| Inner harbour pull (rowing only) | Start at the inner quay, round a float in sheltered water, back to the quay line. About 0.6 nm. | Calm or light air along the quay | Dinghies and skiffs, sails stowed: the skiff runs between strokes, the dinghy turns tight |
| Coconut landing (fun race) | Start off Gullhaven, round the inner Lantern Cays buoy, land at the marked beach for a coconut from the steward, return. About 4 nm. | Light easterly, little swell at the landing | Shallow skiffs and dinghies land quickly; bigger boats go in by tender, clock running |

## 2. The start and the rules
The line runs between the orange flag on the committee boat and the outer starting buoy. The flags set the time; the
sounds and the on-screen countdown help you follow them.

| Countdown | Flag | Sound |
|---|---|---|
| 5:00 | Class flag up | One short |
| 4:00 | Blue-and-white P flag up | One short |
| 1:00 | P flag down | One long |
| 0:00 | Class flag down | One short |

Six rules:
1. Port and starboard: with the wind over your port side, keep clear of a boat with the wind over her starboard side.
2. Windward and leeward: overlapped on the same tack, the boat nearer the wind keeps clear.
3. Overtaking: clear astern on the same tack, keep clear until you have an overlap.
4. Room at a mark: overlapped outside when the first boat reaches the three-length zone, give the inside boat room to round.
5. Touching a mark: get clear of other boats and make one turn that includes a tack and a gybe.
6. False start: over the line at the signal, the committee raises the X flag with one sound; go fully back behind the line and start again, keeping clear.

## 3. Handicaps
Each boat's elapsed time is multiplied by her rating; the lowest corrected time wins. A schooner can cross first and
still lose to a well-sailed dinghy. The rowing race uses elapsed time in its own class.

Worked example: the schooner finishes in 50 min; x 1.16 = 58 min. The dinghy finishes in 70 min; x 0.80 = 56 min.
The dinghy wins by two minutes on corrected time.

| Boat | Rating (starting value) |
|---|---|
| Dinghy | 0.80 |
| Skiff | 0.88 |
| Sloop | 1.00 |
| Cutter | 1.03 |
| Fishing smack | 1.05 |
| Pearl lugger | 1.09 |
| Junk-rigged trader | 1.12 |
| Schooner | 1.16 |
| Classic three-master | 1.19 |
| Expedition ketch | 1.21 |
| Catamaran | 1.27 |
| Racing yacht | 1.32 |

## 4. Ghost boats
| Skipper | Boat | Personality | Habit for the game to copy |
|---|---|---|---|
| Denzil | Sailing skiff | Quiet at the quay, quick to decide afloat | Tacks early for a clear approach to the windward mark |
| Jenefer | Cutter | Likes a course she can sail the same way twice | Waits for a clear lane before tacking out of another boat's wind shadow |
| Bevan | Pearl lugger | Watches the water while everyone watches the flags | Sails a little farther out to stay in the stronger breeze |
| Celia Brooks | Schooner | Carries her way through a turn, never hurries the crew | Sets up wide at a mark and comes out close |
| Kojo Grant | Catamaran | Will sail extra distance to keep the boat moving | Sails long reaches downwind and gybes between them |
| Rosamund Quarless | Expedition ketch | Keeps a little in hand for the end of a passage | Reefs at the first sustained rise in wind; shakes out only in a settled spell |

## 5. Regatta day
| Time | What happens |
|---|---|
| 07:30 | Morwenna briefs the skippers at the harbour office and posts the marks, rounding sides, start order and ratings. |
| 08:30 | The rowing crews race the Inner harbour pull. |
| 09:15 | The passage fleet starts from the headland while the harbour course is clear. |
| 10:00 | The small sailing boats race the Quay triangle in separate starts. |
| 11:30 | The island fleet sets out around Driftwood Key. |
| 13:30 | The Coconut landing starts if the beach steward reports a clear landing. |
| 17:00 | The office posts elapsed and corrected times, takes protests, then confirms the results. |
| 18:00 | Prizes on the quay: a stitched burgee (harbour winner), a carved mahogany boat (passage winner), a hand-sewn sail patch (working-boat winner), a painted oar blade (rowing crew). |
| 18:30 | Fish stew and bread at the Gull and Anchor; the coconut runners bring their cargo to the cook. |

## 6. Townsfolk
- Morwenna, before: "Check your class flag at the office before you take your boat to the line."
- Morwenna, after: "Your elapsed time is on the left of the sheet and the corrected time is beside it."
- Old Tam, before: "Off Whalebone, give the seaward mark room if the swell is throwing white water over it."
- Old Tam, after: "Feel along the sheet where it ran through the block, as a hard race can roughen it there."
- Demelza, before: "Leave yourself enough water to turn after the headland buoy."
- Demelza, after: "Hang your wet sail loose while you eat and it'll be easier to fold."
- Kitto, before: "You'll pick out the outer buoy sooner if you look below the white face of the headland."
- Kitto, after: "Use the steps beneath the lit lamp when you bring the boat in after supper."

## Sources
World Sailing Racing Rules of Sailing (rules 10–12, 18, 26, 29, 31, 44); Caribbean Sailing Association rating rule;
Carriacou Regatta Festival; Bequia Tourism Association.

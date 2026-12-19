# Steam achievements, stats and rich presence

For Colin, to enter on the Steamworks site once Tidewright has an app (Phase 10 wave 1, docs/PHASE10.md). The code is done and
tested without Steam; nothing here can be tried against the real Steam until the app ID is in `desktop/steam.js` (or with
`npm start -- --steam-test-app`, which uses Valve's Spacewar test app 480, where these names do not exist, so Steam refuses
the unlocks and the log says so).

## How it works

- The game's 61 achievements (`achievements.js`) have fixed Steamworks API names in `achievements-steam.js`. The name is
  `TW_` plus the game's own id in capitals, so renaming an achievement's display text never changes it. **Never rename an API
  name after it is on the Steamworks site.**
- When an achievement is earned in the desktop app, the game calls `window.tidewrightDesktop.steam.unlockAchievement(name)`;
  `desktop/steam.js` unlocks it with the Steamworks binding. A save that already holds achievements (played on the web link or
  before Steam) sends them all when it is loaded; Steam ignores repeats.
- On the web link there is no bridge, so none of this runs. In the desktop app with no app ID (today) or with Steam closed,
  the calls are ignored and the game plays on.
- Only the normal game counts: the Creative sandbox and the Survival and Wayfinder modes record achievements in the game but tell Steam nothing, for achievements and stats alike.
- A stat belongs to the Steam account, so it is never lowered: the desktop app sends the larger of the save's number and the one Steam already holds.
- A call counts as done only when Steam took it; a refused one is sent again at the next save or load.
- Stats are whole numbers kept in the save and sent when they change (at most when the game saves); the desktop app sends them
  to Steam's servers at most every 15 seconds and when the game closes.

## Achievements to enter

Steamworks, App Admin, Stats and Achievements, Achievements. For each: the API name, the display name, the description, tick
"Hidden" where the table says Hidden, and two 64 x 64 icons (unlocked in colour, locked in grey; none exist yet, see
docs/STEAM-ART.md). Enter the full description for the hidden ones too: the game's journal hides them until they are earned, and
Steam hides a hidden achievement's text until it is unlocked.

| # | API name | Display name | Description | Hidden? | Progress stat (min 0, max) |
|---|---|---|---|---|---|
| 1 | `TW_WIND_ACROSS_THE_BEAM` | Wind across the beam | Hold at least 3 knots on a reach for 10 uninterrupted seconds. | Visible | none |
| 2 | `TW_ACROSS_THE_WIND` | Across the wind | Tack through the wind and regain 2 knots on the new tack without stopping. | Visible | none |
| 3 | `TW_HOLDING_GROUND` | Holding ground | Drop anchor clear of the reef and kelp and hold there for 20 seconds. | Visible | none |
| 4 | `TW_EASY_ALONGSIDE` | Easy alongside | Moor at Gullhaven when the dock is ready to take your lines. | Visible | none |
| 5 | `TW_A_FITTING_START` | A fitting start | Fit a part in a compatible boat slot. | Visible | none |
| 6 | `TW_A_VARIED_FLEET` | A varied fleet | Sail yourself between two islands in four kinds of boat: an open boat, a keelboat, a multihull and a big rig. | Visible | `TW_STAT_BOAT_KINDS_SAILED` (0 to 4) |
| 7 | `TW_REEF_BEFORE_RAIN` | Reef before rain | Reef before the first gust of a squall and keep sailing until the squall passes. | Hidden | none |
| 8 | `TW_TIME_ON_PAPER` | Time on paper | Win a sailing race on corrected time after another boat crosses the finish first. | Visible | none |
| 9 | `TW_FIRST_FISH_ABOARD` | First fish aboard | Land your first fish on rod and line. | Visible | none |
| 10 | `TW_BACK_TO_WATER` | Back to water | Release a fish by hand and let it swim away. | Visible | none |
| 11 | `TW_CLEAR_OF_ROOTS` | Clear of roots | Throw a cast net in the Tangle Isles and haul it in clear of the mangrove roots. | Visible | none |
| 12 | `TW_EVERY_POT_HOME` | Every pot home | Haul in all three pots you set on one day. | Visible | none |
| 13 | `TW_A_CLEAN_SHOT` | A clean shot | Spear a food fish over open sand, away from the reef. | Visible | none |
| 14 | `TW_BREADTH_OF_TACKLE` | Breadth of tackle | Record a catch with each method: rod, net, pot and spear. | Visible | `TW_STAT_FISHING_METHODS` (0 to 4) |
| 15 | `TW_MEASURED_AND_RELEASED` | Measured and released | Log a fish's length for Demelza at Gullhaven and let it go. | Visible | none |
| 16 | `TW_ONE_LAST_RUN` | One last run | Land a fish on rod and line after it makes one last run at the boat, without breaking the line. | Hidden | none |
| 17 | `TW_BELOW_THE_STEPS` | Below the steps | Dive under Gullhaven's quay and come up beside it again. | Visible | none |
| 18 | `TW_BACK_WITH_BREATH` | Back with breath | Photograph a sea animal under water and surface with at least half your breath left. | Visible | none |
| 19 | `TW_A_WRECKS_OUTLINE` | A wreck's outline | Photograph three different wrecks from outside their hulls. | Visible | `TW_STAT_WRECKS_PHOTOGRAPHED` (0 to 3) |
| 20 | `TW_SAND_UNDERFOOT` | Sand underfoot | Spend 20 seconds diving over a living reef without touching the coral. | Visible | none |
| 21 | `TW_CLEAR_LIFT` | Clear lift | Raise a salvage piece with a lift bag and take it in tow. | Visible | none |
| 22 | `TW_ALL_THE_MARKS` | All the marks | Complete a scored dive at every marked cliff-diving spot. | Visible | none |
| 23 | `TW_THE_QUAY_PELICAN` | The quay pelican | Take a photograph of a brown pelican that earns a research payment. | Visible | none |
| 24 | `TW_A_CAREFUL_VISIT` | A careful visit | Photograph an occupied nest from its viewing place and leave without disturbing the bird. | Visible | none |
| 25 | `TW_FOUR_CLEAR_VIEWS` | Four clear views | Record the perched, flight, feeding and nest poses for one bird that breeds in the islands. | Visible | none |
| 26 | `TW_WINGS_OVER_WATER` | Wings over water | Identify ten different seabird species through binoculars or the spotting scope. | Visible | `TW_STAT_SEABIRDS_IDENTIFIED` (0 to 10) |
| 27 | `TW_FOUND_ON_FOOT` | Found on foot | Photograph five different land animal species while they are calm. | Visible | `TW_STAT_LAND_ANIMALS_PHOTOGRAPHED` (0 to 5) |
| 28 | `TW_A_DISTANT_BLOW` | A distant blow | Photograph a humpback whale and the calf swimming beside her. | Hidden | none |
| 29 | `TW_THE_WHOLE_LIST` | The whole list | Identify all 64 bird species through binoculars or the spotting scope. | Visible | `TW_STAT_BIRDS_IDENTIFIED` (0 to 64) |
| 30 | `TW_A_ROOF_ASHORE` | A roof ashore | Finish building your first house on Driftwood Key. | Visible | none |
| 31 | `TW_PICKED_AT_HOME` | Picked at home | Harvest three different crops from your own garden. | Visible | `TW_STAT_CROPS_HARVESTED` (0 to 3) |
| 32 | `TW_SMOKE_OVER_BREAKFAST` | Smoke over breakfast | Smoke a fish in your own smokehouse on Driftwood Key. | Visible | none |
| 33 | `TW_ROOM_TO_SETTLE` | Room to settle | Welcome a settler who has a house in their preferred size, their requested feature and a place to work. | Visible | none |
| 34 | `TW_WATER_THROUGH_GLASS` | Water through glass | Complete the Driftwood Key aquarium and add your first eligible aquarium fish. | Visible | none |
| 35 | `TW_BACK_TO_THE_SHORE` | Back to the shore | Release an animal after it completes recovery in a care pen. | Visible | none |
| 36 | `TW_HOT_OFF_THE_GRILL` | Hot off the grill | Cook a dish that uses fish and collect the finished meal. | Visible | none |
| 37 | `TW_FRESH_AT_THE_QUAY` | Fresh at the quay | Sell a striped mullet at Gullhaven's quay while it is still on ice. | Visible | none |
| 38 | `TW_PAID_BOTH_WAYS` | Paid both ways | Make a profit on cargo both ways between the same two islands. | Visible | none |
| 39 | `TW_GOODS_FOR_GOODS` | Goods for goods | Trade a fish for pantry goods at Gullhaven's quay. | Visible | none |
| 40 | `TW_THE_TABLE_IS_LAID` | The table is laid | Cook a meal with a fish you caught and an ingredient you grew. | Visible | none |
| 41 | `TW_EVERYONE_ASHORE` | Everyone ashore | Take every person off a boat in distress and bring them into port. | Visible | none |
| 42 | `TW_THROUGH_THE_SQUALL` | Through the squall | Finish a rescue that began in a squall or storm and bring everyone into port. | Visible | none |
| 43 | `TW_HOME_UNDER_TOW` | Home under tow | Tow a disabled boat to port without hitting anything on the way. | Visible | none |
| 44 | `TW_A_PLACE_HERE` | A place here | Welcome a crew member you rescued into a finished home on Driftwood Key. | Hidden | none |
| 45 | `TW_ONE_AT_THE_HELM` | One at the helm | Sail between two islands in co-op with one player steering and another trimming the sails. | Visible | none |
| 46 | `TW_HANDS_ON_DECK` | Hands on deck | Finish a co-op rescue where one player holds the boat alongside and another takes the person aboard. | Visible | none |
| 47 | `TW_A_SHARED_SUPPER` | A shared supper | Cook a meal in co-op with a fish one player caught and produce another player grew. | Hidden | none |
| 48 | `TW_MARKS_IN_STONE` | Marks in stone | Record your first Tavari carving in the journal. | Visible | none |
| 49 | `TW_WHERE_WATER_STOOD` | Where water stood | Read the three stones of the Tide Stair and find its stone face cut with tide marks. | Visible | none |
| 50 | `TW_A_COAST_REMEMBERED` | A coast remembered | Read every stone at two Tavari sites on different islands. | Visible | none |
| 51 | `TW_A_FAR_SHORE` | A far shore | Sail yourself from the home sea to the coral chain and make landfall. | Visible | none |
| 52 | `TW_THE_COLD_COAST` | The cold coast | Make landfall in the north after a voyage. | Visible | none |
| 53 | `TW_A_DAY_BY_THE_VANE` | A day by the vane | Sail a voyage leg of 100 km with the vane or course keeper steering. | Visible | none |
| 54 | `TW_STORES_TO_SPARE` | Stores to spare | Make landfall after a long voyage with the water and food not yet low. | Visible | none |
| 55 | `TW_EVERY_SEA_CHARTED` | Every sea charted | Chart the coral chain and the north. | Visible | none |
| 56 | `TW_THE_LONG_PADDLE` | The long paddle | Sail the reef outrigger three kilometres in the coral chain. | Visible | none |
| 57 | `TW_OARS_IN_THE_FJORD` | Oars in the fjord | Row the fjord boat two kilometres in the north. | Visible | none |
| 58 | `TW_WARM_AGAIN` | Warm again | Chill to nearly full in the north's water, then warm up at a stove or a fire without going under. | Hidden | none |
| 59 | `TW_DRY_FOR_A_MORNING` | Dry for a morning | Spend ten minutes in the cold water of the north in a drysuit. | Visible | none |
| 60 | `TW_A_SHIP_OF_FOUR_MASTS` | A ship of four masts | Make landfall at another region at the helm of the four-masted barque. | Hidden | none |
| 61 | `TW_DOWN_FROM_THE_DAVITS` | Down from the davits | Lower the ship's boat from the barque's davits and hoist it aboard again. | Visible | none |

## Stats to enter

Steamworks, Stats and Achievements, Stats. Every stat: type INT, default value 0, "increment only" ticked, no max change, no
aggregation. Then, on each achievement above that names a progress stat, set the achievement's "Progress stat" to it with
minimum 0 and the maximum shown, so Steam draws a progress bar.

| API name | Display name | Achievement behind it |
|---|---|---|
| `TW_STAT_FISH_CAUGHT` | Fish caught | profile only |
| `TW_STAT_FISH_SOLD` | Fish sold | profile only |
| `TW_STAT_COINS_EARNED` | Coins earned from fish | profile only |
| `TW_STAT_MILES_SAILED` | Nautical miles sailed | profile only |
| `TW_STAT_BOAT_KINDS_SAILED` | Kinds of boat sailed between islands | A varied fleet (goal 4) |
| `TW_STAT_FISHING_METHODS` | Fishing methods used | Breadth of tackle (goal 4) |
| `TW_STAT_WRECKS_PHOTOGRAPHED` | Wrecks photographed | A wreck's outline (goal 3) |
| `TW_STAT_SEABIRDS_IDENTIFIED` | Seabird species identified | Wings over water (goal 10) |
| `TW_STAT_LAND_ANIMALS_PHOTOGRAPHED` | Land animal species photographed | Found on foot (goal 5) |
| `TW_STAT_BIRDS_IDENTIFIED` | Bird species identified | The whole list (goal 64) |
| `TW_STAT_CROPS_HARVESTED` | Kinds of crop harvested | Picked at home (goal 3) |

Notes: "Nautical miles sailed" counts distance made good under sail (sails up, not at anchor), kept by `achievements.js` in the
save as `achProg.sailedM` in metres, from when this version first runs; it has no achievement behind it. The other counting stats
are the lengths of the lists the achievements already keep, so a loaded save reports its true progress at once.

## Rich presence (the friends-list line)

The game builds a short plain sentence from where the player is and sends it at most every 5 seconds, only when it changes:

| Situation | Example |
|---|---|
| Sailing | Sailing the brigantine off Gullhaven (or "in open water" when no island is within 500 m) |
| Moored | Moored at Gullhaven |
| Diving | Diving at Palm Ring |
| Swimming | Swimming off Driftwood Key |
| On an island | Ashore at Driftwood Key |
| On deck | Aboard the sloop off Palm Ring |
| Photo mode | Taking photos off Gullhaven |
| Title screen | In the main menu |
| Co-op (host or guest) | the line above followed by ", in co-op" |

Setup on the Steamworks site, once (App Admin, Community, Rich Presence): add the localisation token `#Status` with the English
text `%status%`. The game sets the rich-presence key `status` to the sentence and `steam_display` to `#Status`.

## Steam not running

In the desktop app, once an app ID is set and Steam is not running (or will not start the game), the page shows one line at the
top for 15 seconds (a click hides it): "Steam is not running, so achievements and friend invites are off. Your game and saves are not affected. Start Steam and restart Tidewright to turn them on." Solo play, saves and the Steam Cloud files all work as normal. With no app
ID yet (every build today) the game says nothing.

## To check on your PC (nothing here can be tried in the cloud)

1. With the real app ID in, the achievements and stats entered and published to your Steam account, run a game from Steam, earn
   "First fish aboard" and see Steam's pop-up; check `%APPDATA%\Tidewright\logs\tidewright.log` for `steam: achievement TW_... unlocked`.
2. Watch a stat move (Steam, Profile, Stats; or `steamcmd`'s `stats`) after a save.
3. Ask a friend to look at your status while you sail, dive and moor.
4. Close Steam, start Tidewright from its folder: one line shows, and a game starts, saves and continues.
5. If the log says "this binding has no achievement API", "no stats API" or "rich presence not set", the pinned steamworks.js
   0.4.0 names that call differently: tell Claude which, and the one function in `desktop/steam.js` is changed.

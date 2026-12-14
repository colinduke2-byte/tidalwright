# Phase 9: own worlds and visits (design note, for Colin's approval)

Status: draft, 14 December 2026. No game code until Colin approves this note. Source of the idea: docs/ROADMAP.md
Phase 9 ("each player keeps their own world, and co-op means visiting a friend's") and docs/VISION.md "Co-op together".

## 1. The short version

Each player's world is their own save. Co-op becomes a visit: one player opens their world, friends visit it, and when a
visit ends every visitor goes home to their own world exactly as they left it, carrying what they earned.

Most of this already exists. Since Phase 6 the host's save has been the truth for the shared things (the Key, the
village, the outposts, the rescue, the pen and tank, the pet, traders, weather, events, the year), and each guest keeps
their own money, catch, gear, journal and skills (coophome.js "THE RULES"). What is missing is the other half: today a
visit leaks into the visitor's own world. Three things, found in the code:

1. **The visitor's boat is moved.** A guest's local boat is driven by the host's snapshots (crew.js), and
   `state.writeWorld` (index.html) saves wherever that boat is. Any save during a visit (a sale, a purchase, sleep)
   writes the host's boat position into the guest's save. When the session ends the guest "sails on their own from the
   shared boat's last position" (docs/PHASE2.md), so their own boat has jumped to wherever the host was.
2. **The visitor's clock is overwritten.** A guest's `state.g.time` is set to the host's time of day every frame
   (index.html, the co-op clock block) and saved that way; a night slept in the host's world moves the guest's own day on.
3. **Nothing says it is a visit.** The screens say "Host a game" and "Join a game", leaving says "You left the game",
   and a page closed mid-session leaves the guest's save holding the host's position with no record of where home was.

The proposal fixes those three and renames the screens. It adds no new network traffic for the core (one optional
field, section 7), changes nothing for a solo game, and changes nothing about what is shared in the host's world.

## 2. What a world holds

A world is one save (`tidewright.save.v1`, or the Creative key). Only the owner's own game ever writes it. Three
groups:

**Stays with the world (the owner's save; visitors see it and never write it).** Already the rule today, unchanged:
- The Key: buildings, material store, Key fund, garden, kitchen and racks, care pen, aquarium and its takings, the pet.
- The village, villagers, settlers, rescued crew, the rescue in progress, outposts and their storage.
- The owner's boats and fleet (shipyard record, looks, damage, mooring), the shared boat's position, anchor and reef.
- The world clock (day and time), weather, events, the year (seasons), the whale fall, lighthouse progress, trader
  ships, regatta courses in progress, contests in progress.

**Travels with the player (the visitor's own save, kept and carried home).** Already the rule today, unchanged:
- Money, upgrades, the fish bag and their own hold (a visitor's catch goes to their own boat's hold even while
  crewing a friend's boat, as shipyard.js does now), shipyard storage and parts, pantry and cooking, crafting stores.
- The journal, species bests, catch register, photos and research, the birding life list, achievements, skills,
  the character and looks, the map fog (`explored`), finds (`found`), story and quest progress, regatta best times,
  Wayfinder milestones, Survival meters, the assist settings.

**Put aside on arrival and put back on the way home (new).** The visitor's own place in their own world:
- Their boat's position, heading, anchor and reef, and where they stood (`state.g.world`).
- Their own clock (`day`, `time`).
- Their mooring (`state.g.dock`): docking.js already keeps it ("back from a friend's game: my own boat, as I left
  her"); the visit record only makes sure it is not lost if the page closes.

## 3. How a visit starts

1. The owner opens their world: "Play with friends", then "Open your world" (today "Host a game"). They get the code.
   Nothing about their game changes; the world is simply open while they play.
2. A friend chooses "Visit a friend" (today "Join a game") and types the code. From the title screen this loads the
   friend's own save first (Continue, or a new game if they have none), exactly as lobby-ui.js does today.
3. When net.js announces the guest mode (the `'mode'` event, not `net.mode`, since net.mode reads 'guest' while the
   join is still waiting; crew.js has the same rule), the new module writes the visit record (section 6) and saves at
   once, before anything of the host's world can reach the save.
4. The visitor arrives aboard the owner's boat, as today. Toast: "You're visiting Colin's world." (owner's name).

## 4. How a visit ends

Any of these ends it, and all four go the same way home:
- **The visitor leaves:** the pause menu and the player list get "Go home" (today "Leave the game").
- **The owner closes their world:** "Close your world" (today "Stop hosting"), or the owner quits.
- **The connection is lost:** net.js's existing give-ups (the host silent past `HOST_SILENT`, or this page's own
  connection down past `GIVE_UP_AFTER`, 25 s), which emit `hostLeft`.
- **The visitor's page closes or crashes:** handled on the next load (section 5).

Going home:
1. coophome.js's existing refunds run first (gifts and sends the owner never took come back).
2. The visitor's boat, their place and their clock are put back from the visit record (`applyWorld()` in
   index.html already does the boat and place from a `world` object; the new module hands it the saved one).
3. The visit record is cleared and the game saves.
4. One message: "You're home." for "Go home"; "Colin closed their world. You're home." for the owner leaving;
   "Lost the connection to Colin's world. You're home." for a lost connection. These replace net.js's "You're sailing
   on your own now." for a visitor. On the owner's side lobby-ui.js's "You stopped hosting. Your friends sail on their
   own now." becomes "You closed your world. Your visitors went home."

The visitor keeps everything in the "travels with the player" list: fish in their bag and hold, money, finds, photos.

## 5. Disconnects and closed pages

- **Owner leaves or the link drops:** section 4. The visitor never "sails on alone in the owner's world" any more;
  that was the old model and it is what moved their boat.
- **A visitor leaves:** unchanged for the owner. Their avatar fades, their seat frees (crew.js), their unclaimed
  sends are handled by coophome.js and cooptrade.js escrow as today.
- **The visitor's page closes mid-visit:** their save still holds the visit record. On the next load, before the
  game starts, `state.load()` (via a hook) sees the record and puts the boat, place and clock back, clears it, and
  says "You're home from your visit to Colin's world." on the first frame.
- **The owner's page closes:** nothing new. The owner's save is their own world and was never touched by visitors.
- **A short drop that net.js recovers from** (under 25 s): still a visit, nothing happens.

## 6. Save format and old saves

One new top-level field, under its own key as docs/PHASE8.md asks:

```
state.g.visit = null | {
  v: 1,
  host: 'Colin',                 // owner's name, for the messages (cleanName, 16 chars)
  world: { boat: {...}, player: {...} },   // the visitor's own place, exactly what writeWorld() returned on arrival
  day, time,                     // the visitor's own clock on arrival
  el,                            // game seconds the owner's clock has moved on during the visit (section 8)
  dock                           // copy of state.g.dock on arrival (null when not moored)
}
```

- While `g.visit` is set, `state.writeWorld` returns `g.visit.world` instead of the live boat, so no save made during
  a visit can hold the owner's boat position. The live `g.time` may still be the owner's (every module reads it for
  night and light); the visit record holds the true own clock, and the load hook ignores the live one.
- Old saves have no `visit`; `migrate()` gives the default `null`. No `SAVE_VERSION` change is needed (an added key
  with a default, the pattern every Phase 6 to 8 module used). Old saves load unchanged.
- Saves that were already polluted by a co-op session before this lands (boat at a friend's last position, clock off)
  cannot be repaired: there is no record of where home was. The boat is still somewhere real in the same sea, so the
  harm is a long sail back. Worth one line in the demo notes.
- The owner's save never gets a `visit` field (an owner is never a visitor at the same time: net.js allows one role).

## 7. Network messages

The core needs none: the visitor's own world never goes on the wire, and everything shared about the owner's world is
already published in `w` (net.js presence, 3 KiB budget). Two small optional additions:

- `w.wo = [name, modeId]` from the owner: the world's name for the screens ("Colin's world", or the Key's name if he
  named it) and its game mode, so a visitor can be told before arriving if it is a Creative world (question 4). About
  40 bytes.
- Nothing from the visitor: cooptrade.js already publishes `ctc` (Creative) and that is enough to apply question 4's
  answer on the owner's side.

Unchanged: presence-only protocol, host authority for shared things, requests with acks, 4 players, the 4-letter code.

## 8. The visitor's clock

Recommendation (question 2): the visitor's own world moves on by exactly as much time as passed in the owner's world
while they were there, as if they had been out at sea. Each frame of a visit adds the forward step of the owner's
clock (`w.clock` day and time, clamped at 0 and at most one day per step) to `g.visit.el`. Going home sets the own
clock to arrival + `el`, so fish in the bag and hold have aged correctly, the garden has grown, the year has moved.

To keep freshness honest during the visit, catches made while visiting are stamped with the own clock (arrival + `el`)
instead of the owner's time of day: a one-line hook in `state.addCatch`/`addLoot` (`S.stampClock`, null in solo).
cooptrade.js already sends a fish's age rather than its catch day, so gifts between friends are right as they are.

The night vote stays as it is: when the owner's night passes, the visitor's `el` moves on by those hours too; their
own `g.day` is no longer moved by `state.sleep()` during a visit (the hook returns early when `g.visit` is set).

## 9. What visitors may change in the owner's world

No change from today's rules (coophome.js, cooptrade.js, contests.js, regatta.js, crew.js, shipyard.js, docking.js):

| Thing | Who decides | Who keeps it |
|---|---|---|
| Catches, finds, photos, research | whoever made them | the one who made them (their own save) |
| Money from sales, the register, the naturalist, rescues, contests | the one paid | the one paid |
| Coins and materials given to the Key fund | the giver (a gift is final once the owner has it) | the owner |
| Building, outposts, village | the owner only; a visitor may start a step the fund fully covers | the owner |
| Garden | anyone picks half of what is ripe | the picker |
| Pots | the setter; anyone may haul a friend's ready pot | the setter |
| Aquarium fish a visitor hands in | | the owner |
| The shared boat: helm, sheets, anchor, reef, mooring | the owner sails; visitors ask (seats, requests) | the owner |
| Fast travel, the skipper, the wind vane | the owner, everyone aboard | the owner |
| Trades and gifts between players | both sides (escrow) | the receiver |
| The owner's own boat parts, fleet and storage | never a visitor | the owner |

One rule is new, about the visitor's side only: a visitor cannot refit, repair or change parts on their own boats
during a visit (shipyard.js already blocks the yard: "You are crewing a friend's boat. Leave their game to work on your
own." becomes "... Go home to work on your own.").

## 10. What stays the same in a solo game

Everything. With nobody visiting, `g.visit` is null, `writeWorld` is untouched, `stampClock` is null and `sleep` runs
as now. The sailing trace (`tests/ship/trace.mjs new --no-gust`) prints IDENTICAL. A solo save written before and after
the change is byte for byte the same apart from `"visit":null` (checked by a test).

An owner's game is a solo game with friends aboard: nothing in it changes either, except the screen wording.

## 11. Risks

- **A module that writes world things into the visitor's save that this note missed.** The audit above covered
  state.js, index.html, crew.js, shipyard.js, ownership.js, docking.js, damage.js, home.js, coophome.js and the
  modules with co-op code. Step 1 adds a test that diffs a visitor's save before and after a visit and allows only the
  "travels with the player" fields to change.
- **Wreck loot and one-time finds** (`g.found`) are per player: a visitor who loots a wreck in a friend's world has
  found it in their own world too. Today's behaviour; question 3.
- **Mixed builds.** A visitor on an older build behaves as today (their own save gets polluted). On the published link
  everyone runs the same build, so this matters only for Steam later, where a version check at join is the fix.
- **The clock bookkeeping** (section 8) touches three hot paths in state.js. Each is a one-line early-out when
  `g.visit` is null, so solo cost is nil, but the hooks are in a shared file and must stay small.
- **Ending a visit while the visitor is mid-action** (diving, a fish on the line, on foot on the owner's Key): going
  home puts them at the helm of their own boat, as a load does today. A fish on the line is lost; worth a line in the
  message if it happens.
- **Presence budget:** only `w.wo` (about 40 bytes) is added; the owner's `w` was measured under budget in Phase 8.

## 12. The work, in steps

| Step | What | Files | Rough size |
|---|---|---|---|
| 1 | The visit record: write on arrival, `writeWorld` returns the saved place, going home on all four endings, recovery on load, messages | new `visits.js` and `visits-rules.js` (pure); hooks in `state.js` (load, writeWorld, sleep), `index.html` (create, wire `applyWorld`), `net.js` status text for visitors | medium: about 250 lines plus tests |
| 2 | The own clock: `el` from the owner's clock, catch stamps, return time | `visits.js`; one hook in `state.js` addCatch and addLoot | small |
| 3 | Screens and words: Open your world, Visit a friend, Go home, Close your world, the toasts; shipyard and travel lines that say "Leave their game" | `lobby-ui.js`, `menu.js` help line, one string each in `shipyard.js`, `coophome-rules.js` | small |
| 4 | The world's name and mode on the wire, and question 4's rule at arrival | `visits.js`, `w.wo` | small |
| 5 | Tests (section 13) | `tests/visits/` | medium |
| later | Bring your own boat (question 1), only if Colin wants it; it would get its own note | crew.js, remote-players.js, a new boat puppet | large |

Steps 1 to 5 fit one building task. Step 1 must land before 2 to 4; 3 and 4 can go together.

## 13. Tests

Node (`node --import ./tests/zone/on-index.mjs tests/visits/rules-node.mjs`):
- The record: written once on arrival, never on the owner's side, cleaned (bad types, huge numbers, a newer `v`).
- Going home from each of the four endings restores boat, place, anchor, reef, mooring and clock.
- Load with a stale record restores and clears it; load without one is unchanged.
- The clock: `el` adds the owner's forward steps, ignores backward jumps and big gaps, crosses midnight, and a night
  slept in the owner's world ages a bagged fish by the same amount at home.
- Solo: a save is byte for byte the same apart from `"visit":null`; the sailing trace prints IDENTICAL.
- The save diff: after a scripted visit only "travels with the player" fields differ from before it.

Browser (two pages, `?net=local`, the existing pattern in tests/coophome/coop.mjs; runs on Colin's PC):
- Visit, crew the owner's boat across the bay, sell a fish, go home: own boat back where it was, fish money kept.
- The owner closes the world mid-sail: visitor home with the right message, no console errors.
- Reload the visitor's page mid-visit: home on load with the right message.
- Visitor moored at home before visiting: still moored after.

## 14. Questions for Colin

1. **Your own boat on a visit.** Visitors crew the owner's boat, as today (my suggestion for now), or should visitors
   be able to bring their own boat and sail alongside? Bringing boats is a large separate piece of work (a second
   boat on the wire, collisions, mooring two boats).
2. **Your clock while you're away.** Your world moves on by the time you spent visiting, as if you were at sea (my
   suggestion: fish you carry age honestly), or it waits exactly as you left it.
3. **Finds in a friend's world.** A wreck you loot or a note you find while visiting counts as found in your own world
   too (today's behaviour, my suggestion), or only in the world where you found it, so you can find it again at home.
4. **Creative and normal worlds.** A normal game may visit a Creative world and the other way round, with nothing
   earned there going home (my suggestion), or visits only between the same kind of world.
5. **Visiting while the owner is away.** Without a server, a world can only be visited while its owner is playing.
   Is that fine for now? Visiting a friend's world while they are offline would need cloud storage of worlds, which
   could come with Steam.

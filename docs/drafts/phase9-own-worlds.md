# Phase 9: own worlds and visits (design note, for Colin's approval)

Status: on hold (Colin, 14 December 2026: wait for now). Draft of 14 December 2026, revised after a read-only review
against the code. No game code until Colin approves this note. Source of the idea: the "Own worlds and visits" line under Phase 9 in docs/ROADMAP.md ("each player keeps
their own world, and co-op means visiting a friend's") and docs/VISION.md "Co-op together".

## 1. The short version

Each player's world is their own save. Co-op becomes a visit: one player opens their world, friends visit it, and when a
visit ends every visitor goes home to their own world as they left it, carrying what they earned.

Most of this already exists. Since Phase 6 the host's save has been the truth for the shared things (the Key, the
village, the outposts, the rescue, the pen and tank, the pet, traders, weather, events, the year), and each guest keeps
their own money, catch, gear, journal and skills (coophome.js "THE RULES"). What is missing is the other half: today a
visit leaks into the visitor's own world. Found in the code:

1. **The visitor's boat is moved.** A guest's local boat is driven by the host's snapshots (crew.js), and
   `state.writeWorld` (index.html) saves wherever that boat is. Any save during a visit (a sale, a purchase, sleep)
   writes the host's boat position into the guest's save, and when the session ends crew.js leaves the boat where the
   host's was. Their own boat has jumped to wherever the host sailed.
2. **The visitor's clock is mixed with the owner's.** A guest's `state.g.time` is set to the host's time of day
   whenever it drifts more than 5 s (index.html, the co-op clock block) and saved that way, while the guest's own day
   keeps moving by itself: at midnight (`advanceTime`), in a bed or at a beach fire (`state.sleep`), and in the bunk or
   an outpost hut (travel.js `skipClock`). The day and the time in a guest's save come from two different worlds.
3. **A few modules write the owner's world into the visitor's save:** travel.js's position fields (`g.travel.at`,
   `from`, `leg` follow the host's boat), lighthouse.js (a visitor's part or oil also lands in their own `g.light`),
   whalefall.js (`g.whalefall.seen` and `jobs` stamped from the host's fall).
4. **Nothing says it is a visit.** The screens say "Host a game" and "Join a game", leaving says "You left the game",
   and a page closed mid-session leaves the guest's save holding the host's position with no record of where home was.

The proposal fixes these and renames the screens. It adds no network traffic for the core (one optional field,
section 7), changes nothing for a solo game, and changes nothing about what is shared in the host's world.

## 2. What a world holds

A world is one save (`tidewright.save.v1`, or the Creative key). Only the owner's own game ever writes it. Three
groups:

**Stays with the world (the owner's save; visitors see it, and it never ends up in theirs).** Already the rule:
- The Key: buildings, material store, Key fund, garden, kitchen and racks, care pen, aquarium and its takings, the pet.
- The village, villagers, settlers, rescued crew, the rescue in progress, outposts and their storage.
- The owner's boats and fleet (shipyard record, looks, damage, mooring), the shared boat's position, anchor and reef.
- The world's weather, events, the year (seasons), the whale fall, lighthouse progress, trader ships, regatta courses
  and contests in progress.

**Travels with the player (the visitor's own save, kept and carried home).** Already the rule:
- Money, upgrades, the fish bag and their own hold (a visitor's catch goes to their own boat's hold even while crewing
  a friend's boat, as shipyard.js does now), shipyard storage and parts, pantry and cooking, crafting stores.
- The journal, species bests, catch register, photos and research, the birding life list, achievements, skills, the
  character and looks, the map fog and waypoint, finds (`found`) and wreck salvage (`wrecks`), story and quest
  progress, regatta best times, Wayfinder milestones, Survival meters, the assist settings.
- Their clock (section 8: it moves on with the visit).

**Put aside on arrival and put back on the way home (new).** The visitor's own place in their own world:
- Their boat's position, heading, anchor and reef, and where they stood (`state.g.world`).
- Their mooring (`state.g.dock`). docking.js already re-moors on return ("back from a friend's game: my own boat, as I
  left her"); the copy in the record covers a closed page, and a failed re-mooring that nulls `g.dock`.
- travel.js's `at`, `from` and `leg`, their own `g.light` and `g.whalefall` (the three leaks in section 1, point 3).

## 3. How a visit starts

1. The owner opens their world: "Play with friends", then "Open your world" (today "Host a game"). They get the code.
   Nothing about their game changes; the world is simply open while they play.
2. A friend chooses "Visit a friend" (today "Join a game") and types the code.
3. Order matters. net.js switches to guest mode inside `net.join` (the `'mode'` event), and only then does lobby-ui.js
   start the game: from the title screen it calls Continue or New game after the join, so at the moment of the
   `'mode'` event the friend's save is not even loaded yet. So the record is not written on that event. It is written
   at the top of the first game frame in guest mode with no record yet, before index.html's `if (state.paused)` branch
   and before `crew.update`: that branch still runs crew.update for a guest (the character creator pauses a New game),
   so a later hook would see the owner's boat. That first frame comes after Continue or New game has loaded the save
   and `applyWorld()` has placed the boat (lobby-ui.js does both in the same call as the join). Until the record
   exists, `state.save()` does nothing while the announced mode is 'guest' (a one-line guard). Both the guard and the
   record use the mode net.js announced with its `'mode'` event, as crew.js does, never raw `net.mode`: a failed join
   resets `net.mode` without an event.
4. If the loaded save still holds a record from an earlier visit, it was resolved on load (section 5) before this.
5. The visitor arrives aboard the owner's boat, as today. Toast: "You're visiting Colin's world." (the owner's name).

## 4. How a visit ends

Any of these ends it, and all of them go the same way home:
- **The visitor leaves:** the pause menu and the player list get "Go home" (today "Leave the game").
- **The owner closes their world:** "Close your world" (today "Stop hosting"), or the owner quits.
- **The connection is lost:** net.js's existing give-ups (the host silent past `HOST_SILENT`, or this page's own
  connection down past `GIVE_UP_AFTER`, 25 s), which emit `hostLeft`.
- **The visitor's page closes or crashes:** handled on the next load (section 5).

Going home:
1. coophome.js's existing refunds run first (gifts and sends the owner never took come back).
2. `g.world` is set from the record and `applyWorld()` (index.html, which reads `g.world`) puts the boat and place
   back; it also puts the player at the helm with the boat stopped, as a load does. `g.dock`, travel's position fields,
   `g.light` and `g.whalefall` are set back from the record. This runs inside the `'mode'` handler, so docking.js's own
   re-mooring, which runs after it, finds the boat at home.
3. The record is cleared and the game saves.
4. One message: "You're home." for "Go home"; "Colin closed their world. You're home." when the owner leaves;
   "Lost the connection to Colin's world. You're home." for a lost connection. net.js emits `'mode'` before
   `'hostLeft'`, so the restore runs on `'mode'` and the message is picked on the next frame (or from `hostLeft`). They
   replace net.js's "You're sailing on your own now." for a visitor. On the owner's side lobby-ui.js's "You stopped
   hosting. Your friends sail on their own now." becomes "You closed your world. Your visitors went home."

The visitor keeps everything in the "travels with the player" list: fish in their bag and hold, money, finds, photos.

## 5. Disconnects and closed pages

- **Owner leaves or the link drops:** section 4. A visitor never "sails on alone in the owner's world" any more; that
  was the old rule and it is what moved their boat.
- **A visitor leaves:** unchanged for the owner. Their avatar fades, their seat frees (crew.js), their unclaimed sends
  are handled by coophome.js and cooptrade.js escrow as today.
- **The visitor's page closes mid-visit:** their save still holds the record. A hook inside `state.load()`, before it
  emits `'load'` (many modules read the save on that event), sets `g.world`, `g.dock` and the other put-aside fields
  back from the record and clears it. `menu.onContinue` then calls `applyWorld()` as usual and the boat is home. First
  frame: "You're home from your visit to Colin's world."
- **The owner's page closes:** nothing new. The owner's save is their own world and was never touched by visitors.
- **A short drop that net.js recovers from** (under the give-up times): still a visit, nothing happens.

## 6. Save format and old saves

One new top-level field, under its own key as docs/PHASE8.md asks, with `visit: null` in `emptyGame()`:

```
state.g.visit = null | {
  v: 1,
  host: 'Colin',                 // owner's name, for the messages (cleanName, 16 chars)
  world: { boat: {...}, player: {...} },   // the visitor's own place: what writeWorld() returned on the record's frame
  dock,                          // copy of state.g.dock (null when not moored)
  travel: { at, from, leg },     // copies of travel.js's position fields
  light, whalefall,              // copies of g.light and g.whalefall
  hostDay0, day0                 // the owner's day and the visitor's own day on arrival (section 8)
}
```

- While `g.visit` is set, `state.writeWorld` returns `g.visit.world` instead of the live boat, so no save made during
  a visit holds the owner's boat position.
- Old saves have no `visit`; `migrate()` fills `null`. No `SAVE_VERSION` change (an added key with a default, the
  pattern every Phase 6 to 8 module used). Old saves load unchanged.
- Saves already moved by a co-op session before this lands (boat at a friend's last position) cannot be repaired:
  there is no record of where home was. The boat is still somewhere real in the same sea, so the cost is a sail back.
  Worth one line in the demo notes.
- The owner's save never gets a record (net.js gives a page one role at a time).

## 7. Network messages

The core needs none: the visitor's own world never goes on the wire, and everything shared about the owner's world is
already published in `w` (net.js presence, 3 KiB budget). One small optional addition:

- `w.wo = [name, modeId]` from the owner: the world's name for the screens ("Colin's world") and its game mode, so a
  visitor can be told before arriving if it is a Creative world (question 4). About 40 bytes. On the owner's side,
  cooptrade.js's existing `ctc` presence field already says whether a visitor is Creative.

Unchanged: presence-only protocol, host authority for shared things, requests with acks, 4 players, the 4-letter code.

## 8. The visitor's clock

Recommendation (question 2): one live clock all through the visit, and the visitor's own world moves on by the time
they spent there, as if they had been out at sea.

- During the visit the visitor's time of day is the owner's (as today), and their day moves only with the owner's:
  each frame sets `g.day = day0 + (host day − hostDay0)` from `w.clock`, placed beside index.html's co-op clock block.
  `hostDay0` is taken from the first `w.clock` that arrives (a host still in the title lobby publishes none yet), and if
  the owner's day ever goes backwards (they loaded another save) the base is taken again rather than the day going
  down. index.html's `coopDay` stays as it is: schools and seasons keep reading the owner's own day number. The guest's own midnight wrap, `state.sleep`
  and `skipClock` may still move it for a moment, but the next frame puts it back, so nothing double counts and no
  early-outs are needed in state.js or travel.js (the bed, fire, bunk and hut all keep working, the night vote decides).
- Because there is one clock, freshness, gift ages (cooptrade.js), outpost storage, cooking and the journal all read
  the same day and time as the catch stamps. Nothing else needs a hook.
- Going home keeps the clock as it is. The visitor's world is now later by the visit's length; their fish have aged by
  the same amount, the garden has grown, the year has moved on.

The other answer to question 2 (the world waits exactly as you left it) would mean setting the clock back on the way
home and re-dating every item caught or carried during the visit; possible, but more code and more to test.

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
| Lighthouse parts and oil a visitor brings | the visitor gives, the owner's lamp room takes them | the owner (not the visitor's own lighthouse any more) |
| The shared boat: helm, sheets, anchor, reef, mooring | the owner sails; visitors ask (seats, requests) | the owner |
| Fast travel, the skipper, the wind vane | the owner, everyone aboard | the owner |
| Trades and gifts between players | both sides (escrow) | the receiver |
| The owner's own boat parts, fleet and storage | never a visitor | the owner |

One wording change on the visitor's side: shipyard.js's "You are crewing a friend's boat. Leave their game to work on
your own." becomes "... Go home to work on your own."

## 10. What stays the same in a solo game

Everything. With nobody visiting, `g.visit` is null and every hook is a null check. The sailing trace
(`tests/ship/trace.mjs new --no-gust`) prints IDENTICAL. A solo save written before and after the change is the same
apart from `"visit":null` (checked by a test). An owner's game is a solo game with friends aboard: nothing in it
changes either, except the screen wording.

## 11. Risks

- **Another module writes the owner's world into the visitor's save.** The review grepped the guest branches of every
  co-op module and found only the ones in section 1; it was not a line-by-line audit. Step 1 adds a test that diffs a
  visitor's save before and after a scripted visit and allows only the "travels with the player" fields to change.
- **Wreck loot and one-time finds** (`found`, `wrecks`) are per player: a visitor who loots a wreck in a friend's
  world has found it in their own world too. Today's behaviour; question 3.
- **Raw `net.mode` reads** (index.html's weather and clock blocks, docking.js) say 'guest' while a join is still
  waiting. Safe today only because the lobby pauses the game; the new code uses the announced mode, as crew.js does.
- **Mixed builds.** A visitor on an older build behaves as today. On the published link everyone runs the same build;
  for Steam later a version check at join is the fix.
- **Ending a visit mid-action** (diving, a fish on the line, on foot on the owner's Key): going home puts them at the
  helm of their own boat, as a load does. A fish on the line is lost.
- **Presence budget:** only `w.wo` (about 40 bytes) is added.
- **Order of `'mode'` handlers:** visits.js registers after coophome.js so the refunds run before going home.
- **Quit to the title and Continue while still a visitor:** the load hook resolves the record and the next frame
  writes a fresh one, which is right, but the "You're home" message must be held back while the mode is still guest.
- **Right after a visitor sleeps,** the day and time can flick back until the owner's next clock arrives (the time
  flick exists today). Harmless, but the test for the bunk checks it settles.

## 12. The work, in steps

| Step | What | Files | Rough size |
|---|---|---|---|
| 1 | The record: written on the first guest frame, save guard before it, `writeWorld` returns the saved place, going home on all endings, recovery inside `state.load`, messages | new `visits.js` and `visits-rules.js` (pure); small hooks in `state.js` (`emptyGame`, `save`, `load`, `writeWorld`), `index.html` (create, the frame hook, `applyWorld`) | medium: about 250 lines plus tests |
| 2 | The clock: day from the owner's day steps | `visits.js`, next to index.html's co-op clock block | small |
| 3 | Put-aside fields: travel position, `g.light`, `g.whalefall`, `g.dock` copies | `visits.js` only (copy on arrival, set back on going home) | small |
| 4 | Screens and words: Open your world, Visit a friend, Go home, Close your world, the toasts | `lobby-ui.js`, the status lines in `net.js`, the help line in `menu.js`, one string in `shipyard.js` | small |
| 5 | The world's name and mode on the wire, and question 4's rule at arrival | `visits.js`, `w.wo` | small |
| 6 | Tests (section 13) | `tests/visits/` | medium |
| later | Bring your own boat (question 1), only if Colin wants it; it would get its own note | crew.js, remote-players.js, a second boat puppet | large |

Steps 1 to 6 fit one building task. Step 1 lands first; the rest follow in any order.

## 13. Tests

Node (`node --import ./tests/zone/on-index.mjs tests/visits/rules-node.mjs`):
- The record: written once, on the first guest frame after the save is loaded (also when that frame is paused, as in
  the character creator), never on the owner's side, never on the `'mode'` event; cleaned on load (bad types, huge
  numbers, a newer `v`). A failed join leaves no record and no save guard.
- No save is written while net reads 'guest' and no record exists.
- Going home from each ending restores boat, place, anchor, reef, mooring, travel position, `g.light`, `g.whalefall`.
- Load with a stale record restores and clears it before `'load'` is emitted; load without one is unchanged.
- The clock: the day follows the owner's day steps across midnight, a bed, a beach fire, the bunk and a hut, and a
  fish caught on the visit has the same age at home as it showed on the visit.
- Solo: a save is the same apart from `"visit":null`; the sailing trace prints IDENTICAL.
- The save diff: after a scripted visit only "travels with the player" fields differ.

Browser (two pages, `?net=local`, the pattern in tests/coophome/coop.mjs; runs on Colin's PC):
- Visit from the title screen with a saved game, and with no save (New game and the character creator): the save is
  not overwritten, the record holds the real home.
- Visit, crew the owner's boat across the bay, sell a fish, go home: own boat back where it was, money kept.
- The owner closes the world mid-sail: visitor home with the right message, no console errors.
- Reload the visitor's page mid-visit: home on load with the right message.
- Visitor moored at home before visiting: still moored after.

## 14. Questions for Colin

1. **Your own boat on a visit.** Visitors crew the owner's boat, as today (my suggestion for now), or should visitors
   be able to bring their own boat and sail alongside? Bringing boats is a large separate piece of work (a second boat
   on the wire, collisions, mooring two boats).
2. **Your clock while you're away.** Your world moves on by the time you spent visiting, as if you were at sea (my
   suggestion: one clock, fish you carry age honestly), or it waits exactly as you left it.
3. **Finds in a friend's world.** A wreck you loot or a note you find while visiting counts as found in your own world
   too (today's behaviour, my suggestion), or only in the world where you found it, so you can find it again at home.
4. **Creative and normal worlds.** A normal game may visit a Creative world and the other way round, with nothing
   earned there going home (my suggestion), or visits only between the same kind of world.
5. **Visiting while the owner is away.** Without a server, a world can only be visited while its owner is playing.
   Is that fine for now? Visiting a friend's world while they are offline would need cloud storage of worlds, which
   could come with Steam.

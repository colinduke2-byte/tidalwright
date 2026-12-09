# Writing guide: tone, names, dialogue and lore

Written by agent PG for the player's pick: "a tone and style guide for names, dialogue and lore, so the cast and story
feel like one world".

How to read this page:
- Sections 1 to 6 describe what the writing in the code does today and turn it into rules. Quotes are from the code, with
  the file. Where the code breaks a rule, the section says so.
- Section 7 is the lore bible: what the code already says, the contradictions in it, and what to do about each.
- Section 8 is a **Proposal**: an outline that ends with the big discovery that opens the drowned capital. Everything
  marked **Proposal** is a suggestion for the lead and the player. Nothing in the game has been changed.
- This guide covers words. For the Tavari's history and the list of fragments, `docs/STORY-RUINS.md` is the outline and
  `story.js` is the text.

---

## 1. Voice and tone

The voice of the whole game is **warm, plain and a little dry**. It sounds like a patient fisher who knows the water and
does not need to impress you.

Rules:
1. **Plain words, short sentences.** One idea to a sentence. Say what a thing is and what to do. No long build-ups.
2. **Warm, not bubbly.** The game is on the player's side. It does not shout, joke at the player's expense or gush.
   No exclamation marks in player text (the code has none). Wonder comes from the thing described, not from the adjectives.
3. **A little dry.** A small understatement is welcome: "Keep Dion away from the wine" (`wrecks.js`, the ancient trader's
   cargo tag), "I harpooned whales off Whalebone when I was your age. I would not do it now" (`town.js`, Old Tam). One dry
   touch in a passage is enough. Never a pun, never sarcasm.
4. **Concrete before abstract.** Name the object: a hook, a clay boat, a basket of salt, a rusted door. Avoid "mystery",
   "ancient power", "secrets", "legend" as plain nouns in the writing.
5. **Grounded and a touch mysterious, no magic.** The story is "a real seafaring people whose coast sank" (`STORY-RUINS.md`).
   Odd things have physical causes the player can half work out. Something may stay unexplained but never supernatural.
6. **Sentence case everywhere.** Titles, buttons, tabs, item names, page headings: "Fish market", "Lamp oil", "The star
   disc: first piece". Capitals only for the first word and for proper names ("Gullhaven", "California sheephead").
7. **British English**, as the code already uses: harbour, colour, metres, grey, programme only if needed. Keep it.
8. **No slang that dates**, no memes, no brand names, no real-world pop culture, no "epic", "awesome", "grind", "loot
   drop", "XP", "nerf". Fish are fish, coins are coins.
9. **Short.** A toast: a title of 2 to 6 words and one line under it. A job: one line. A rumour: one or two sentences. A
   lore page: 40 to 70 words.
10. **Honest.** Say when something is made up ("They are made up for the game, not real fish prices", `market.js:291`) or
    estimated. Never promise a reward that is not there.

Before and after (the weak column is invented for contrast; the other column is real text):

| Weak | In the voice |
|---|---|
| "WOW! You found an epic ancient treasure chest!" | "The chest held 240 coins and a silver goblet." (`discoveries.js:883`) |
| "Quest updated: investigate the mysterious lighthouse." | "The tower door is rusted shut. Her cottage is right there." (`lighthouse.js:491`) |
| "You cannot do that." | "Bring the boat to the dock first: the shipwright works on her there." (`shipyard.js:544`) |

---

## 2. How the characters speak

Each voice has a one-line summary, rules and a sample from the code. Keep every line of a character inside its rules.
A character never explains the game's rules in the voice of the game: they say what they know, from where they stand.

### 2.1 The people of Gullhaven (`town.js`, the `FOLK` list)

They are a small harbour town: English west-country in flavour, with Cornish first names. Townsfolk are known by a first
name and a job, never a surname.

| Character | Role | Voice line | Rules | Sample from the code |
|---|---|---|---|---|
| Morwenna | Harbour master | Brisk, fair, a little stern. | Talks in short rules and consequences. Speaks for the harbour ("the harbour remembers"). Never chatty. | "Do good work and the harbour remembers. Do bad work and it remembers longer." |
| Old Tam | Retired whaler | Slow, rueful, knows a lot. | Speaks from memory ("when I was your age"). Offers something for a drink. Regrets whaling and says so without a speech. Storms and weather are his subject. | "I harpooned whales off Whalebone when I was your age. I would not do it now." |
| Jory | Net mender | Gentle, wry, watches birds. | Compares his work to fishing. Gives practical animal tips: where birds dive, what bites where. | "Mending nets is like fishing, only the fish never come." |
| Elowen | Chandler | Practical, a bit proud of the stock. | Talks in lists of things and prices. Names an exact price when she has one. | "Rope, lamp oil, hooks: if it floats or sinks, I sell it." |
| Piran | Shipwright | Quiet, proud of good wood. | Talks about boats the way a carpenter would: hulls, copper, how she moves. Never about money. | "Copper on the bottom, she slides like a seal." |
| Demelza | Fisher | Cheerful, confident, a fisher's rules of thumb. | Short tips with a rule in them. Passes on gossip with "they say". | "Snapper bite all day on the reef. Tuna want a lure that moves." |
| Kitto | Lamplighter | Dreamy, dutiful, loves the evening. | Speaks in routines and lights. Points at far things. | "Every lamp lit by dark, every lamp out by dawn." |

Rules for all of them (and for any new townsperson):
- Each says one thing per line, then stops. Three lines a person at most per visit.
- One real piece of help per character: a hint, a price, a rule. Never only atmosphere.
- Use "you" for the player. No "traveller", no "stranger" except Morwenna's formal rank names.
- Nobody speaks about the story directly unless asked by a rumour. They say what a local would know.

### 2.2 Job clients (`missions.js:62-91`)

Clients are named the way a town talks about them: "the Gull and Anchor", "the cannery", "Mrs Penhale's smokery",
"Captain Rowe's wall", "Dr Quayle, the naturalist", "the harbour office chart room". Rules: a place or a person with a
title, lower case "the" in the middle of a sentence, never a company. A client has a need and no speech. The text of a job
is one plain order: "Bring {kg} of fish in before the storm". One to fix: "the Corrib's insurers" (`missions.js:77`)
pays for a wreck from 130 years ago, so no insurer could still exist. Use "the harbour museum" or a collector.

### 2.3 The lost people's words (the Tavari, `story.js`)

Their words are the main literary voice of the game. They are carved, scratched, painted or pressed into clay, so they are
short and they are about things people could touch.

- First person ("I am Ama", "We cut this step") or a plain list ("Forty-four boats out at the new moon, forty-four home").
- Household and work objects: baskets, hooks, hearth, quern, net weights, steps, salt, boats with eyes on the bow.
- Time is told in tides, summers, lifetimes and generations: "the third time in my life", "twelve lifetimes", "seven summers old".
- No gods, no spells, no kings. The sky is "the turning sky". They never say "ancient" about themselves.
- Feeling is stated flatly and the weight sits in the detail: "I gave her boat to the sea so she would have something to sail."
- Each fragment is 30 to 70 words, with at most one pointer to another place.
- They say "Take it, and remember us." They never beg.

Samples: the tide marks (`story.js` f10): "At the bottom the lines are a hand apart. Near the top they are an arm apart." The last
step (f12): "I tell him it is so the sea has to climb to reach us."

### 2.4 The keeper, the captains and the crews (found notes)

| Voice | Where | Voice line and rules | Sample |
|---|---|---|---|
| Ada Marrow, lighthouse keeper | `lighthouse.js:61-93` | Tidy, practical, unsentimental; a keeper's habit of dates and tasks ("Eleventh night"). Admits what she does not know. | "The bell has no rope." |
| Captain Edmund Hale | `discoveries.js:61-66` | Educated, driven, increasingly tired. Letters that begin "To whoever finds this". Names his crew with care (Tomas, Mara). | "Whoever you are, it is yours now." |
| Juan Ortega, master of the San Telmo | `wrecks.js:80-83` | Formal, tired, resigned. Log prose, "I say it is badly charted". | "If it can be raised, it is there." |
| Will and Tom (the Kittiwake) | `wrecks.js:84-87` | Brotherly, hurried, lightly criminal. Letters and manifests in pencil. | "Do not open the box." |
| The Corrib's manifest and log | `wrecks.js:88-91` | Dry cargo clerk: numbers and cargo, then a short line of weather. | "Glass falling fast." |
| Sam, the seaplane pilot | `wrecks.js:92-95` | Cheerful and reassuring to hide fear, writing to Ruth with a message for Dad. | "Tell Dad the watch kept time." |
| Lieutenant Okafor, the submarine | `wrecks.js:96-99` | Crisp naval log: time, depth, fact. Ends on the one thing that mattered. | "The gauge was wrong, not the sea." |
| The narrator of toasts and UI | everywhere | The game itself: calm, specific, never chatty. See section 6. | "The door groans open. The stair goes up into the dark." |

Rules for any new found note: it is written by one person, to one reader, in their own ordinary voice; it names one
object and one fact; it ends on a human detail rather than a revelation. The dead never say "if you are reading this I
am already dead". They write as if the reader will be a friend.

### 2.5 The animals

The encyclopedia is the voice of an attentive naturalist: true, short, specific. See section 5.

---

## 3. Naming rules

### 3.1 What exists today

| Kind | Examples in the code | The pattern |
|---|---|---|
| Islands (`atlas.js:8-25`) | Driftwood Key, Palm Ring, Emberpeak, Tangle Isles, Gullhaven, Lantern Cays, Stillwater Rock, Whalebone | A thing seen plus a land word: Key, Ring, Isles, Cays, Rock. Or one compound word: Emberpeak, Gullhaven, Whalebone. |
| Sea landmarks (`landmarks.js:57-93`) | The Needle, Kestrel Light, Mareth bell buoy, The Drifter, White Horses, Smoke Water, The Turning, The Crown, The Blue Hole, The Whale Fall, The Fan Garden, The Chimneys, The Clam Bank | "The" plus a plain thing seen or heard. Surface places have a physical name; dives have a garden or hole name. |
| Fishing spots (`events.js:79-142`) | Sunrise Point, Gannet Ledge, The Seam, Palm Ring Pass, Ember Drop, Muddy Mouth, Heron Creek, Shark Edge, The Boilers, Trench Lip | A fisher's name for a spot: what it does, what lives there, or what it looks like. |
| Features of the sea floor (`seafloor.js`) | The Whalebone Wall, The Hollow Tooth, The Sentinel, The Span, Ember Bore | Body parts and building words for rock. |
| Mangrove channels (`islands/mangrove.js:19-32`) | Heron Run, Eel Cut, Firefly Reach, the Still Pool, the Grandmother Tree | Animal plus a water word; family words for old trees. |
| The lost people's sites (`story.js:16-31`) | Seren, The Watcher, The Tide Stair, The Star Ring, The Quiet Halls, The Last Landing | The Tavari's own plain names for a place by what it does for people. |
| Ships | San Telmo, Kittiwake, Corrib, Wren; the trading sails Morning Star, Kestrel, Patience, Three Sisters, Wanderer, Grey Lady (`town.js:67-72`) | A saint, a seabird, a river, a virtue, a number of women, a plain word. |
| Gullhaven people | Morwenna, Old Tam, Jory, Elowen, Piran, Demelza, Kitto | Cornish first names, with "Old" for the aged. |
| People in the notes | Ada Marrow, Edmund Hale, Mara, Tomas, Juan Ortega, Okafor, Ruth, Sam, Lykos, Dion | A full name for the person who wrote the note; first names for the people they mention. |
| Tavari people | Ama Tavi, Nimi, Teru | Two syllables, open vowels, ending in a vowel. |
| Legendary fish (`rarity.js:84-120`) | Old Brassjaw, The Pale Rider, The Moonfish, Old Thunder, The Kelp King | "Old" plus what you see or hear; "The" plus an epithet earned from a place or weather. |
| Wrecks | The ancient trader, the galleon (San Telmo), the schooner (Kittiwake), the steamer (Corrib), the seaplane, the lost submarine | A plain type name first; the ship's own name once you read the story. |

### 3.2 Rules

**Places**
1. Name a place for what a visitor sees, hears or does there, not for who found it. Prefer one or two words.
2. Surface landmarks take a physical name (The Needle, White Horses). Dive sites take a living or built image (The Fan Garden,
   The Hollow Tooth). Drowned human sites take "The" plus a function (The Watcher, The Last Landing).
3. Capitalise like a name when it is on the map: "The Needle", "Heron Run". Inside a sentence, a name keeps its capitals and "The"
   becomes "the": "past the Needle". Use "the" with a capitalised name only if "The" is part of the printed name.
4. No two places share a first word unless they are on purpose the same family. Today these clash and need a decision:
   - **Ember** is on six things: Emberpeak, Ember Drop, Ember Bore, Ember glass, Ember idol and the crater eel.
   - **Heron** names Heron Run, Heron Creek and the star disc's constellation "the Heron" (`story.js` f13).
   - **Crown** is both the seamount The Crown and Crown Bank.
   - **Kestrel** is both Kestrel Light and a trading sail.
   - **Lantern** is Lantern Cays and the channel id `lantern` (shown as Firefly Reach). The ids do not show, so this is fine.
   Proposal: keep the island and landmark names; rename the weaker duplicates when they are next touched (the Heron constellation
   to "the Heron's Neck", the trading sail Kestrel to "Skylark").
5. Directions in text use the map: north is up, and the sea to the south is +z (`atlas.js:3`). See the contradictions in 7.3.

**Boats**
6. A boat is named with one word or a short phrase: a seabird, a virtue, a saint, a river, a number of sisters or a colour of
   weather. Not "The Black Pearl" style. Historic ships use their real kind of name: a Spanish galleon has a saint's name, a
   steamer a river. The boat's kind is part of how we introduce it: "the steamer Corrib".
7. A boat is always "she". Italics are not used; the name is written plain, capitalised.
8. The player names their own boat in the shipyard; any text that mentions it uses the name in quotes the way the shipyard does
   (`shipyard.js:590`).
9. Planned boats keep their type in the name ("the flats skiff", "the junk-rigged trader"), and a ship's own name is earned in play.

**People**
10. Townsfolk are first name plus job. Outsiders and the dead get a full name once, then the first name or a title. Old people get
    "Old": Old Tam. Fish with the same "Old" are a Gullhaven habit (Old Brassjaw, Old Thunder); keep it only for creatures
    fishers have watched for a long time.
11. Draw first names from one palette: Cornish and west-country for Gullhaven (Morwenna, Jory, Elowen, Piran, Demelza, Kitto),
    plain English or Spanish or West African surnames for travellers and wrecks (Marrow, Hale, Ortega, Okafor, Penhale, Rowe,
    Quayle, Calder, Rook), short open names for the Tavari.
12. **Avoid near-twins.** Today there are many: Ada and Ama; Mara, Marta, Mareth, Marrow and Morwenna; Hale for both Captain
    Hale and the contest rival Marta Hale (`events.js:210`). Proposal: either make Marta Hale a descendant of Edmund Hale, which
    is a good link and is worth a line, or rename her. Rename the lighthouse keeper's surname or the keeper to break "Ada/Ama"
    only if both are used in the same page.

**Fish nicknames**
13. A fisher's nickname describes what you see or hear, or where and when it shows: Brassjaw, Thunder, Pale Rider, Moonfish,
    Kelp King. Two words after the article at most. No puns, no jokes, no people's names.
14. The nickname is a real fisher's habit: it is "what they called it" in the encyclopedia fact, never the game's brand.
    ("Whalers called it the Pale Rider.")
15. The facts of a legend say where and when in plain terms and then a human detail: "Divers swear it lives in the hold."

**The lost people's words**
16. Tavari names are two syllables, open vowels, ending in a vowel (Ama, Nimi, Teru). A capital or great place gets a longer
    name that still follows the sound (see 8.1). Their year words are tides, summers and generations, never numbers of years.
17. Everything they name is something they used: a boat with eyes on the bow, a quern, a hook, a basket, the turning sky.

---

## 4. Rumours and hints

Rumours are the main way the game points at places without markers. They are short, in a person's voice, and they never
give coordinates.

### Rules

1. **Specificity ladder.** Say one thing from each rung that applies, in this order, and stop: (1) what is there, (2) a visible
   landmark to find it by, (3) a rough direction, (4) a time or a condition. Never all four unless the thing is hard to find.
2. **One or two sentences, about 120 characters or fewer.** Chart rumours that mark the map are shorter still, about 50
   characters: "Surf in open water, west of the wreck field" (`landmarks.js:71`).
3. **A person says it.** "An old hand reckons...", "A fisherman cut his nets loose in the Stillwater kelp and swore he
   saw iron down there", "They say her log is still in there, if the gulls have left it."
4. **A direction and a thing, not a distance.** "Giant clams north of the Mareth bell." Say "about a kilometre" at most.
   The map circle shows how rough the hint is.
5. **Never promise treasure.** The rumour says what a place is like, not what you will get. "They say" and "reckons" keep it honest.
6. **Hints must be true.** If a rumour says "west of the wreck field" the thing is west of it (check against `atlas.js`).
7. **Timely rumours say when.** "On the full moon the groupers gather at {place}. That is {when}." (`events.js:233`.)
8. **A hint can point to a hint.** A Tavari fragment points to a site, which on the map becomes an approximate circle until
   found (the `hints` field in `story.js`). A discovered place may point to one more, never to three.
9. **No rumour needs the player to be told twice.** A rumour is heard once, saved, and kept in the journal.

### Good examples already in the game
- "A pale ring with a black eye, two kilometres west of Driftwood Key." (the Blue Hole; says what it looks like, a distance, a direction)
- "A burial mound in deep water east of the white cliffs, where two stacks stand as one against the evening sun." (the Quiet Halls: a
  landmark and a time of day)
- "A great stone head on the shelf north of the bone island, looking home." (the Watcher; it said "south" until the layout review, December 2026)

### A hint repaired (layout review, December 2026)
- The keeper's log said the lens prisms went down in "the wreck field south of Palm Ring" (`lighthouse.js:65`), but the wreck field
  is north-east of Palm Ring. A rumour that points the wrong way costs the player's trust. See 7.3.

---

## 5. Journal and encyclopedia text

### Species facts (rules from `species/README.md`; run `node species/validate.mjs` to check them)
- Two or three sentences. Each ends with a full stop. At most 170 characters each. No exclamation marks.
- True, short and interesting: what it does, how it lives, how to find it. Real fish stay real; the game's invented species
  do not claim real latin names.
- The first fact says what it is or does; the second says where to find it or how it behaves.
- Sample: "Regal blue tangs graze algae in small groups and dart into the coral when scared." (`species/README.md`)
- Legends use "they say": "Divers swear it lives in the hold." (`rarity.js`).
- Protected animals say so in one sentence: "Seahorses are protected. Watch it hold on with its tail."
- Species names: sentence case, common name first, latin in its own field.

### Landmark and place notes (`landmarks.js`, `atlas.js`)
- Two or three sentences. First: what it looks like. Second: what happens or lives there. Third (optional): what to do or not do.
  "Look, but leave them be." (the Clam Bank)
- Never "breathtaking", "stunning", "majestic". Say the size: "50 m out of deep water".

### Journal entries
- Headings are nouns: "Lost people", "The lighthouse", "Rumours", "Hidden places". No "Quest".
- Entries are in the order of the story, not the order found (`STORY-RUINS.md`: "in story order whatever order they were found in").
- A discovery entry names the place, says in one line how it was found and what it adds. A set shows "have of need" and its reward in coins.
- Never write the journal as a to-do list. It records what the player knows and what is still unknown, in the player's own voice
  as a plain notebook: "The tower door is rusted shut. Her cottage stands beside it." (`lighthouse.js:714`).

### Lore pages (wreck pages, Tavari fragments, notes)
- A title for the object, an "era" or "what" line, and 40 to 70 words in the author's voice.
- Always a physical object in the title: "A lead cargo tag", "A clay token", "A smudged letter", "A manifest that lies".
- Lore pages tell, they do not explain. The player puts them together (the epilogue only comes after 14 of 20 fragments).
- A page may end on a question; the journal never answers it for the player.

---

## 6. User interface text

### Rules
1. **Plain sentences.** A button or label is a verb or a noun, a message is a sentence. No jargon, no codes, no ellipses
   for style.
2. **Sentence case.** "Sell everything", "Fish market", "Price list". Keys are written by name: E, Esc, M.
3. **Name the real cause in errors, then say what to do.** The pattern in the code is good: "Not enough money: it costs 120
   coins and you have 80." (`state.js:69`). "Bring the boat to the dock first: the shipwright works on her there."
   (`shipyard.js:544`). "You are crewing a friend's boat. Leave their game to work on your own." (`shipyard.js:544`).
   Never "Something went wrong", "Invalid action" or "Error 3".
4. **Say what was lost or gained, with numbers.** "Sold 6 fish for 84 coins." "Released: your bag is full. Sell fish or move
   them to the boat's hold." (`catch.js:51`).
5. **Toasts have a title and one line.** The title is what happened; the line is the useful detail or the next step.
   ("The tablets fit. Somewhere inside, stone grinds on stone.") Keep a toast to 3 seconds of reading.
6. **Hints are labelled as hints.** Anything made up or estimated says so ("made up for the game, not real fish prices", `market.js:291`).
7. **One word for one thing.** Coins (not gold, money or cash), bag (on you) and
   hold (on the boat), market (the stall), shipyard (the slip), journal, chart (bought, on the map), map (M).
8. **Interaction prompts** are "E" plus a verb phrase: "E open the market", "E sleep until morning". Keep the lowercase
   verb, no full stop.
9. **Numbers.** Write digits. Use a thousands separator from four digits up ("38,000"), always. Units after a space: "5 kg", "120 m",
   "3.7 km". The clock is "Day 12, 07:00".
10. **Accessibility.** Never say "click here"; say what it does. Do not use colour as the only way to say something (a "best price today" tag
    has words). Panels have text names (`aria-label`) in sentence case.

### Where the code breaks the rules today (fix when next touched)
| Where | Now | Better |
|---|---|---|
| `state.js:69`, `shipyard.js:547`, `charts.js:52`, `fishing.js:613`, `spear.js:698` | "Not enough money: ..." | "Not enough coins: ..." so the currency is one word everywhere. |
| `market.js:276` and similar | Prices written as `1500` | `1,500`, as the shipyard does with `toLocaleString` (`shipyard.js:656`). |
| `town.js:47` | Elowen: "if it floats or sinks, I sell it" | Make the line true (a larger stock, see `docs/PROGRESSION.md` problem 14) or make the line modest: "Rope, lamp oil, a bucket: ask and I will find it." |
| `missions.js:77` | "the Corrib's insurers" | "the harbour museum" |
| `lighthouse.js:65` | "the other wrecks south of Palm Ring" | "the wrecks north-east of Palm Ring" (see 7.3) |

---

## 7. The lore bible (what the code already says)

### 7.1 Who and what

**The Tavari, the lost people** (`story.js`, `ruins.js`, `docs/STORY-RUINS.md`).
- "The people of the turning sky". Fishers, salt makers and navigators on a long coast of low hills that is now a scatter of islands.
- Seren was their harbour town (Palm Ring was the hill above it). Their dead are buried under the white cliffs of Gullhaven (the
  Quiet Halls). Their navigators watched the stars from Ama's Hill, a drowned seamount between Emberpeak and Whalebone (the Star Ring).
  Ama Tavi "who first read the turning sky" is the great stone head, the Watcher, north of Whalebone, looking home toward Seren.
- The sea climbed for generations (the quay raised three times in one life, the well turned salt, the tide marks on the Tide Stair)
  and then "the night of the shaking": the ground dropped the height of a man and a wave came over the houses.
- Survivors buried their dead, gathered at the eastern shoal and sailed east "on the line of the morning star, to find a shore that
  stays". The harbour master's last tally counts 31 boats and 212 people. They left their gold on the Last Landing "for
  whoever comes after us" and asked to be remembered. "If anyone reads this, light a fire on the Tide Stair at midwinter, so we can see the
  way home." (`story.js` f20).
- The unsolved mystery: the farewell stone is signed with a knot; the old fishers of Driftwood Key tie the same knot, the "turning
  knot", and no one remembers why.
- 20 fragments at six sites, an epilogue ("What became of the Tavari") after 14 fragments and the farewell stone.

**The lighthouse keeper, Ada Marrow** (`lighthouse.js`).
- Kept the Lantern Cays light "for thirty years". The company men took her brass lamp; she hid it in the drowned stone tower at the end of the old mole in the Palm Ring lagoon
  (the Tavari's own lighthouse base at Seren, though the game does not say so). The fog bell went to the Mareth buoy and was lost in a gale. The clockwork weights were lost in the kelp and the lens
  prisms went down with a schooner in the wreck field.
- Her last entry: "Eleventh night. The light went out on its own. The lens was still turning, there was oil in the lamp, and nobody was in the tower but me, on
  the stair. Then the fog bell rang once. The bell has no rope." She never learned why. The note under the lamp, if the player relights it: "Keep her turning: two flashes every ten seconds." The player is paid 600 coins.
- Unresolved on purpose so far: why the light went out and why the bell rang.

**Captain Edmund Hale and the Wren** (`discoveries.js:61-66`, `wrecks.js:90`).
- Six notes found in bottles and on the sea floor. Hale, captain of the Wren, sought "a temple under the sea off Emberpeak, sealed by a door with
  three suns carved on it". He found three stone tablets (the sea-stack cave at Gullhaven, the cave in the Palm Ring blue hole, the burnt tunnel on Emberpeak). His crew wanted to go home. He went down alone.
  "It opened. Everything they said was true. The Wren lies in the deep water north of Whalebone. I am too tired to swim up." He asks that someone "tell Mara I tried".
- The Corrib's log (130 years ago) says a Captain Hale boarded at Driftwood Key, asking about old charts and "the temple off Emberpeak".
- In the game the door, the temple and the Ember idol (worth 1,500 coins) are built (`discoveries.js:364-460`). The Wren is not a wreck in the game.

**The wrecks and their eras** (`wrecks.js:75-101`)

| Wreck | Age in the text | What it adds |
|---|---|---|
| The ancient trader | Over 2,000 years | Oil and wine for the house of Lykos at "the harbour of the white cliffs". A token: "thanks to the sea for a safe crossing... we did not get one." |
| The San Telmo, galleon | About 400 years | Silver for the crown; "a bank that is on no chart". Ortega's chest. |
| The Kittiwake, smuggling schooner | About 200 years | Rum, tobacco and a box behind the boards. |
| The Corrib, steamer | About 130 years | Sewing machines, tinned peaches, mail, the bank's strongbox; Captain Hale as a passenger. |
| The patrol seaplane | About 80 years | Sam's letter to Ruth; the watch that kept time. |
| The lost submarine | About 70 years | Lieutenant Okafor's log; a depth gauge that "shows the depth you had, not the depth you have"; she struck bottom "on the lip of the trench, bow up". |

**The people of today:** the Gullhaven cast (2.1), the job clients, and the contest rivals (Marta Hale, old Ferris, Ines Calder, Tobin Rook, the
Gannet sisters, Pell the ferryman; `events.js:210`).

### 7.2 Timeline as the code implies it

| When | What |
|---|---|
| Long ago | The Tavari: the sea rises for generations, the night of the shaking, the voyage east. No date in the code ("many generations before Driftwood Key had a dock"). |
| Over 2,000 years ago | The ancient trader, sailing to "the harbour of the white cliffs". |
| About 400 / 200 years ago | The San Telmo; the Kittiwake. |
| About 130 years ago | The Corrib sinks with Captain Hale as a passenger. |
| After that | Hale's Wren expedition: the temple, the tablets, the last note (no date). |
| About 80 / 70 years ago | The seaplane; the submarine. |
| Before today, about 30 years of her service | Ada Marrow keeps the Lantern Cays light. The light goes dark; the lamp parts are scattered. |
| Today | The player. |

### 7.3 Contradictions and gaps, with a suggested fix for each

| # | What clashes | Where | Suggested fix (Proposal) |
|---|---|---|---|
| 1 | Hale is the captain of the Wren, and also a passenger on a steamer that sank 130 years ago. | `discoveries.js:61`, `wrecks.js:90` | Not a clash if Hale survived the wreck. Say so: add to note 1 "I have not trusted a steamer since the Corrib," or add a line to the Corrib's last page. The Corrib then explains why he is obsessed with charts. |
| 2 | The Wren "lies in the deep water north of Whalebone", but Hale writes his last note at the temple off Emberpeak, and the trench and the submarine are south of Whalebone. The Wren is not in the game. | `discoveries.js:66`, `atlas.js:23,30` | Decide: add the Wren as a small wreck on the trench lip (south of Whalebone) and fix "north" to "south", or leave the Wren unfound and say "off Whalebone". If the Wren is added, it is the natural place to find Hale's last log. |
| 3 | The keeper's log puts the wreck field "south of Palm Ring". The wreck field is at (3100, -3200) and Palm Ring at (1900, -1300): the wrecks are north-east of Palm Ring (north is up, `atlas.js:3`). | `lighthouse.js:65`, `atlas.js:19,33` | Change the text to "north-east of Palm Ring". |
| 4 | The id `deep-north` is the trench, and the trench is south of the dock by the map. Text elsewhere correctly says south. | `atlas.js:30` | Rename the id to `deep-south` when a save-safe moment arrives (the journal uses it, `journal.js:33`), or keep the id and never print it. |
| 5 | A trading ship called "the house of Lykos" sailed to "the harbour of the white cliffs" over 2,000 years ago, but the Tavari, who buried their dead under those cliffs, are many generations older and are gone. Who lived at Gullhaven's harbour? | `wrecks.js:76`, `story.js` f07 | Date the Tavari at three to four thousand years ago and say a later people settled Gullhaven. The trader dealt with them. They respected the burial mound, which is why "nothing is taken from the burials". |
| 6 | The Tavari asked to be remembered, and the fishers' knot survives, but the epilogue says "no one knows where they landed, or if they did". The tally's "so we can see the way home" suggests a return. | `story.js` EPILOGUE, f20 | Not a clash: a hook. Section 8 answers it. |
| 7 | The submarine sank because its depth gauge stuck, and the navigator said "the sounding does not agree with the chart". Why the chart is wrong is never said. | `wrecks.js:97,99` | A hook for the ending (section 8). |
| 8 | Ada's night is unexplained: the light went out, the lens turned, the bell rang with no rope. | `lighthouse.js:93` | A hook for the ending: a tremor from the same ground that sank the coast. |
| 9 | "The Corrib's insurers" would pay for a wreck of 130 years ago. | `missions.js:77` | Use "the harbour museum" or "a collector". |
| 10 | Near-twin names and repeated words (Ada/Ama; Mara, Marta, Mareth, Marrow, Morwenna; Hale twice; Kestrel twice; Heron three times; Ember six times). | section 3.2 | Rules in section 3.2. |
| 11 | Elowen says she sells anything that floats or sinks, but the chandlery sells only a bucket and lamp oil. | `town.js:47,746-751` | Rewrite the line, or widen the stock (a rope, a lantern), see `docs/PROGRESSION.md`. |

---

## 8. Proposal: the outline to the ending

This section is a **Proposal** for the lead and the player to change. It keeps everything the code already says and uses
every loose end above. Names marked "working" are placeholders to be settled under section 3.

### 8.1 The idea in one paragraph

The Tavari did not simply vanish. Seren was a harbour town; their great city, the capital, stood on the far end of the long coast, where it
met the open sea. Its harbour was closed by a sea-gate worked by the tide. When the coast dropped, the gate and the city went under
and the harbour master sealed the gate on purpose: "We could not hold it." The survivors sailed east to find a shore that stays. They
never found one. A generation later their boats came back, to a coast that had changed, and the returned people became the first
fishers of Driftwood Key. They forgot the city and kept the turning knot. The big discovery is the way into the capital: the player
lights the way home as the harbour master asked, and the gate answers.

Working names (Proposal): the capital is **Tavaren** ("the house of the turning sky"); the sea-gate is **the Long Gate**.

### 8.2 What the player has by each point

The story follows the progression map in `docs/PROGRESSION.md`: it should finish around hour 40 to 50, and every beat is optional.

**Act 1, hearsay (hours 0 to 8)** (all exists)
- Rumours at the tavern, the keeper's cottage, the first wreck pages, the temple column that breaks the surface at Palm Ring.
- Seeds that must be planted early and must not be explained: the turning knot (on a fisher's net, in a job, on a dock rope), Ada's bell, the
  submarine's wrong gauge, Hale's door with three suns.

**Act 2, the coast (hours 8 to 25)** (exists)
- Seren, the Watcher, the Tide Stair, the Star Ring, the Quiet Halls. Fragments 1 to 18 teach the way the Tavari lived and how they
  navigated by stars. The lighthouse is relit; the brass lamp comes up from Seren's drowned tower.
- Hale's temple opens (three tablets, `discoveries.js:452`).

**Act 3, the line (hours 25 to 40)** (the first half exists)
- The star disc is whole and points east: the Last Landing, the farewell stone, the last tally, the epilogue (exists).
- New: inside Hale's temple (behind the three-suns door) the player finds more than an idol: **a chart room**. The wall is a carved chart of the whole
  drowned coast, and a second line runs from the Star Ring **south** to the lip of the trench, to a sign that is the turning knot. Hale's last
  page lies there. His note "Everything they said was true" now means something: they said there was a city.
- New: the submarine's log gets a fourth page, found only once the chart room is known. The navigator's sounder showed a flat shelf at
  40 m where the chart showed 200: the **roof of a harbour wall**, not the sea floor. "The gauge was wrong, not the sea" turns out to be half true: the chart was wrong.
- The Wren is placed on the trench lip (change 2 in 7.3), with Hale's last log: he came by sea to see the gate, was caught by the storm, and went back down the
  coast to die at the temple.

**Act 4, light the way home (hours 40 to 48)** (new)
- The last tally says: "light a fire on the Tide Stair at midwinter, so we can see the way home." Until now it read as a plea. With the chart room it reads as
  an instruction: the returning boats steered for the fire and the light.
- What the player does: have the Lantern Cays light relit (done in Act 2), carry a can of lamp oil to the Tide Stair (the same oil the market sells,
  `town.js:725`), and be there on the midwinter spring tide, the lowest of the year. The sea draws back from the old sill, as it did in the painting at the Quiet Halls (f17).
- The lamp is not magic: the tide-clock of the Long Gate is the Tide Stair itself. Its lowest landing carries a stone sill that the lowest tide
  uncovers for about an hour. The fire on the stair lines up with the relit light on a bearing. The line points to the gate on the trench lip.
- Without seasons (a Phase 8 system) the same can be triggered by the biggest spring tide in `tides.js` every game year; the text says "midwinter" only once
  seasons exist.
- A tremor, as a physical cause, ties the loose ends: the bell on the Lantern Cays rang once on Ada's night because the same ground that dropped the coast
  moved again. Tremors make the bell ring, and in Act 4 one makes the sill move.

**Act 5, the drowned capital (hours 45 to 50, then free play)** (new)
- At the lowest tide before dawn the Long Gate lifts a few metres. The player sails or swims in. The first view is a flooded harbour basin with a wide stair
  down into the dark and, far below, the shape of the city: the region of the huge world (`docs/ROADMAP.md`, Phase 11 and on).
- The last page: a clay tablet in the same hand as the last tally. The harbour master of Seren, who "goes with the last boat and closes this tally", also came
  back: "We came back. The shore that stays was this one. We built on the hill above the old harbour and we tied the knot so our children would know the way. Do not rebuild the
  city. Keep the light." The people of Driftwood Key are their grandchildren, which is why they tie the knot and no one remembers why.
- Ending: a short card in the journal, "What became of the Tavari" (a new final page that replaces the last line "or if they did"), and a toast: "The
  Long Gate is open. Your charts now run beyond the trench." Free play continues: the capital is a place to explore, not a boss.

### 8.3 Pieces that must be written (Proposal)

| Piece | Where | Words |
|---|---|---|
| Hale's chart room: wall chart, Hale's last page | the Emberpeak temple | about 120 |
| The submarine's fourth page | the lost submarine | about 50 |
| The Wren and Hale's last log | a small wreck on the trench lip | about 80 |
| The harbour master's second tally (the return tablet) | the drowned capital | about 70 |
| A tavern rumour line for each act, in Old Tam's and Jory's voices | `town.js` rumours | about 20 each, six in all |
| One line in the Corrib log or note 1 that Hale survived | `wrecks.js:90` | about 25 |
| The journal's final "What became of the Tavari" page | `story.js` EPILOGUE | about 80 |

### 8.4 Rules the story must keep

- No magic. Every strange thing has a physical cause: a tremor, a tide, a sounder reading a wall.
- Nothing is a lock. The capital is reachable by a long voyage for anyone who dares (`docs/VISION.md`), the ending only changes what the player knows and what is on the chart.
- Every beat can be found in any order inside its act, as the fragments already can (`story.js`).
- No death scenes and no permanent loss. The dead wrote to a friend; the living came home.
- Every new line follows sections 1 to 6.

# Tidewright character review (Phase 8)

Review lead: charreview, branch `wip/p8-charreview`, 9 December 2026. Scope: the player (character.js, player.js,
looks-char.js, char-ui.js and the camera where it frames the character), co-op players (remote-players.js), the co-op crew
(crew.js), the townsfolk, rescued crew and settlers (town.js, villagers.js, rescues.js, people-data.js, settlers.js) and the
ship's pet (pet.js, pet-model.js). swimpose.js and swimbend.js turned out to be the animals' swim filters (whales, fish),
not the sailor's: nothing in them touches a person, so they are out of this review.

Method: screenshots at 1280 x 720, deviceScaleFactor 1, in the real game (index.html) with the simulation frozen and the
camera placed by hand; each picture was looked at. The scripts are in `tests/charreview/` (lib.mjs, maker.mjs, actions.mjs,
social.mjs; run them one at a time, `node --import ./tests/zone/on-index.mjs tests/charreview/<script>.mjs [sections]`).
The pictures are in `p8shots/character/` (not committed: the repository ignores `*.png`; see the appendix for where
they are) and the contact sheet of all 84 is `p8shots/character/sheet.jpg` (committed). Code
was read for every finding marked "code". The machine was shared with many agents, and the headless browser was killed for
memory several times; every picture listed in the appendix was taken, and the gaps are named there.

## The verdict in one paragraph

The sailor is a solid procedural toon character: one skinned mesh of about 8,000 triangles (3,600 far), 38 bones, a
blended animation state machine with real hand IK for the rod, the tiller and the dock edge, good swimming, a calm face that
blinks, glances and squints, and a wardrobe of period cloth. What keeps it from the AA look the boats and the water now
have is, in order: a thin, long-legged body with a small head and tiny hands that reads as a mannequin at play distance; a
face whose toon shadow breaks into hard triangles; clothes that are four shapes recoloured (24 items, 4 tops, 1 cut of
trousers) with no cloth motion; no foot planting on decks, slopes and steps; one idle that never changes with the weather,
the deck's heel or what you just did; and the people around you, who are the same mesh in other colours, walk between stops
with nothing in their hands, never work, never talk with their bodies, and (the co-op crew aboard) are posed by hand
without the animator at all. The pet is the best-finished character in the game.

## Ranked problems

Severity: A breaks the AA look or is plainly wrong in play; B is clearly below the bar; C is polish. Each names the file and
function to change. "Shot" names the picture in `p8shots/character/`.

### A1. Body proportions and silhouette read as a mannequin (A)
character.js `buildCharacter` / `makeGeo` (the torso profile `TP`, `DIM`, `HEAD`, `BUILDS`), shots stand-34, run-a,
line-builds-skins, line-builds-side. The figure is 1.79 m with a head of about 0.29 m (6.2 heads), legs 0.8 m from hip to
sole, very thin shins and forearms, small hands and feet. In the stylised toon look the rest of the game has (chunky boats,
fat palms, round reef) this reads as a realistic adult drawn with too little mass: at the usual camera distance the limbs
are lines and the hands vanish. The three builds (slight, average, sturdy) change the torso by 8 percent and the limbs by
10 percent; side by side they barely differ (line-builds-side), and everybody is the same height.
Best in class here: a 5.5 to 6 heads figure, a bigger head and hands (hands about 1.25 times today), thicker forearms and
calves, a readable waist and shoulder line, feet that sit flat and wide, builds that change the silhouette (shoulders, belly,
hips, neck) and a height range of 0.92 to 1.06.

### A2. The face shading breaks into hard triangles (A)
character.js `makeGeo` (head rings, `headRing`, `faceZ`) and the smoothing in the geometry builder (`part(..., creaseDeg)`),
shots stand-34, fish-fight-close, face-*. Under the toon ramp the cheek and jaw show one large dark triangle that jumps as
the head turns; the nose and brow make jagged bands. Low ring counts plus per-face smoothing give normals that the hard toon
step makes visible.
Best in class: face normals taken from a smooth proxy (a sphere or ellipsoid centred in the head, blended to the true
normals at the jaw and nose), the standard trick for toon faces: the light then falls across the face as one clean shape.
It costs no triangles. The same for the hair cap. Also seen close up: there are no ears at all (face-side shows a flat
slab from cheek to nape; nothing in `makeGeo` builds an ear), the neck is a long thin cylinder, freckles are square
pixels (face-front), and a pale sliver shows at the edge of the full beard (face-beard).

### A3. Co-op crewmates aboard are posed by hand, not animated (A)
crew.js `poseStanding`, `poseTrimmer`, `poseHauler`, `poseLookout`, `poseRod` and the deck walk cycle in `syncVisuals`
(code). A friend at a sheet, the lookout or the stern rod is a fixed pose; walking on deck is a two-joint swing of hips,
knees and shoulders; nobody blinks, breathes or turns the head, and the hat, scarf and creel do not move because
`updateSecondary` is never called. The same friend on the dock is fully animated by remote-players.js. The rescued crew
aboard (villagers.js `updateAboard`) run the animator but stand in the idle and get one arm bent by hand at the lookout.
Best in class: every person aboard runs `createAnimator` with the seat or station as its mode ('sails', 'helm', 'crew'),
hands on real rope and rail points with the existing IK, and their weight moving with the boat.

### A4. Townsfolk, rescued crew and settlers never do anything (A)
town.js `updateFolk`, villagers.js `updateVillage`, settlers.js walker update (code; shots town-*, line-crew,
line-settlers). Fourteen Gullhaven townsfolk have jobs in their data (net mender, chandler, shipwright, lamplighter, fisher)
and a route of stops; at a stop they stand in the idle. They carry nothing, never sit, never work, never gesture when they
talk (`talk` only turns them to face you), and the lamplighter's evening round is a walk to a post and a stand. Every route
follows the one street polyline (`routeTo`), so after a minute the town walks in single file down the same line (shot
town-elowen: five people in a row). At the tavern in the evening the benches and tables are there and nobody sits
(town-tavern-evening). Every townsperson wears the player's own fishing kit, creel, knife and coil of line on the belt
(town-tam, town-jory), because `buildCharacter` adds it to everyone (only the bathing costume has a `bare` switch).
Talking to someone, you point the spear at their face (town-talk): the tool is never lowered in town. The people on
Driftwood Key walk between home, work and the fire and stand at each. Townsfolk have `castShadow = false` (for the budget)
and so look pasted onto the street.
Best in class: each job has a work loop at its stop with a prop (mending a net on a frame, coiling rope, sawing at the slip,
rolling a barrel, sweeping, lighting a lamp with a pole, a fisher gutting at a table), people sit on benches and steps, pairs
stop to talk with hand gestures and a nod, the old whaler leans on the tavern wall with a pipe, and every person has a soft
contact shadow.

### A5. Everyone is the same person in other clothes (A)
character.js `lookOf` / `makeGeo`, town.js `FOLK`, rescues.js `LOOKS`, settlers.js `SETTLERS[].look`, people-data.js
(code; shots line-crew, line-settlers, town-*). All 30 or so named people share one body, one height and one head; age shows
only as grey hair, children only as `scale`. The silhouette of a crowd is a row of identical posts.
Best in class: a look record per person with height, build, age (posture: a stoop, a belly, slower walk), face shape
(jaw, cheek, nose length), and a few signature pieces (an apron, a leather cap, a pipe, spectacles, a cane, a shawl, rolled
sleeves) so each named person is recognisable from 30 m by silhouette alone.

### A6. The clothes are four shapes recoloured, with no layers, wear or motion (A)
character.js `makeGeo` (tops `camp | jersey | vest | jacket`, legs `shorts | trousers`), looks-char.js `WARDROBE` (code;
shots line-tops-*, line-legs-feet). The yellow oilskin jacket, the short wool jacket, the waxed canvas smock and the pilot's
blue coat are the same `jacket` mesh in four colours; all five trousers are one cut; reef shoes and deck shoes are the same
`shoe`. Nothing hangs: no coat skirts, no shirt tails outside the belt, no open collar, no rolled cuff with thickness. The camp shirt's collar is two separate slabs that float off the neck (face-front, face-34). There
is no wear (patches, darker seams, salt stains, sun-fading) even where the item's own text says so ("the elbows are neatly
patched", "faded to grey along the shoulders"). The canvas shorts flare like a short skirt (stand-34, maker-body).
Best in class: per item shape: an oilskin with a stiff high collar and toggles, a smock with a yoke and a long hem over the
hips, the pilot's coat with skirts that swing and brass buttons, wide-legged "slops" for sailors of the period, a waistcoat,
a sash; wear painted into the vertex colours from the item text; and two or three bones of secondary motion for coat skirts,
a shirt tail and a sash (the same spring as the hat ribbon).

### A7. No foot planting: feet slide, float and sink on decks, slopes and steps (A)
character.js `createAnimator` `ground` and `update` (code), player.js `animate`, shots walk-b, deck-*, town-*. Feet are
placed by forward kinematics only; the hips do not drop for the lower foot and no foot lines up with the deck's heel, a
step, the quay edge or a hillside. On a heeled deck both soles stay level with the world; on a stair or slope one foot
floats and the other sinks. The stride length follows the speed so flat ground is mostly fine, but walking is 3.3 m/s (a
brisk 12 km/h) and the stride is close to a run's (walk-a).
Best in class: two-bone leg IK to the ground or deck under each foot with the pelvis lowered to the lower foot, the
foot pitched and rolled to the surface normal; on deck the body stays upright while the legs take the heel; a walk at a
believable 1.6 to 2.0 m/s look (the animation can be tuned to the game's 3.3 m/s by a longer, softer stride with more knee).

### B1. The idle never changes (B)
character.js `ground` (code; shots rain-dock, night-dock, stand-*). Rain, a storm, night, cold, the deck's motion, a long
run, a catch: the same weight shift and look-around. No reaction to rain (hunch, a hand to the hat brim, wiping the face),
none to the boat rolling (knees soften, a hand to the shrouds), no tired breathing after a sprint beyond a faster breath
clock, no impatient idles (stretch, look at the sky, adjust the hat, check the knife), no wet look in the rain.
Best in class: a small idle bank chosen by context (weather, time, place, what you hold), wet clothes and hair in the rain,
and one-shot reactions after a big catch, a fall, a dive.

### B2. The straw hat stays on in the water (B)
character.js `createAnimator` `update` (hatOn rule) and `updateSecondary` (code; shots swim-tread, swim-crawl-a,
swim-sprint). Swimming at the surface, even a sprint crawl with a mask on, keeps the palm hat square on the head; it is
pushed back only for the hat kind 'hat' when the mask is on, and then only a little. Diving hides it. It reads as clipping.
Best in class: the hat hangs on its cord down the back at the surface (a cord bone, one spring), comes off when you dive
and is on again a moment after you climb out.

### B3. Hand and arm clipping in scripted poses (B)
character.js `actions` (the rod 'landed' pose), shots fish-landed, fish-fight-close. Landing a fish, the right forearm goes
through the hat brim and the face; the landed fish is not shown in the hand. Holding the rod at rest the reel hand sits in
the shirt. The co-op spear held at rest passes the hat brim.
Best in class: the catch held up at arm's length beside the head, the hat tipped back, a look at the fish and a grin.

### B4. Expressions are one face (B)
character.js `updateSecondary` (expressions block), shots face-*, fish-fight-close. Squint, a pressed mouth under water and
a slight effort and smile are all there is. No open mouth (gasp on surfacing, a shout in a storm, a laugh), no frown, no
talking. Nobody's mouth moves when a line of dialogue is shown.
Best in class: five or six mouth shapes as small vertex offsets or swapped mouth quads (closed, smile, open, grin, O,
grimace), brows that can rise and knit, and a simple talk loop (mouth shapes by syllable count) for townsfolk and crew when
their line is on screen.

### B5. Hair is a rigid helmet (B)
character.js `makeGeo` (`scalp`, `lock`) and `updateSecondary` (hair spring on `hairB` only), shots line-hair-*,
dive-kick, swim-*. Five styles; only the ponytail has links. Under water the hair does not float (one small drift of the
whole cap), wind and running move only the fringe a little. The crop and the tousle are close in silhouette.
Best in class: 8 to 10 styles with clear silhouettes (a long plait, a bun, a headscarf over long hair, a shaved side, long
loose hair, a queue tied with a ribbon, a sailor's pigtail), 2 or 3 spring bones per style for long hair, the whole mass lifting
under water.

### B6. Hands are mittens with boxes for fingers (B)
character.js `makeGeo` (hand: `f1`, `f2`, `th`), shots hands-open-grip, hand-close, fish-fight-close. Each finger is a box,
the palm is a box, there is one grip value per hand. At the close camera and in photos the hands look unfinished.
Feet are the same story: bare toes are one darker block across the foot (foot-bare), and a grey sliver pokes out of the toe
of the quay boots (foot-quayboots).
Best in class: a chunkier, rounded hand with three finger groups (index, the rest, thumb) and four grip poses (open, rest,
grip, point), sized up as in A1.

### B7. Swimming: good, but rigid and gear-poor (B)
character.js `swim`, `breastPose` (code; shots swim-*, dive-*). The strokes are well timed to the thrust (crawl, breast,
fin kick with a glide, duck-dive) and roll with the waves. What is missing is spine flex (the body is a plank from
shoulder to knee in the fin kick), the head turning to breathe in the crawl, bubbles from the mouth and nose on the way
up, and a creel and knife that sway in the water rather than sticking out.

### B8. The character maker is small and plain (B)
char-ui.js `drawPreview`, `body`, `previewInit`, shots maker-body, maker-face, maker-clothes, maker-water. The picture is
280 x 400 CSS px with the whole figure in it; the face is about 25 pixels tall, so the eye, brow and nose choices cannot be
judged. It is one still pose, lit flat. Options are text buttons; there is no face close-up, no idle, no random button, no
height. A new game opens it before you have seen the world, which is right, but nothing tells you that clothes are found and
bought later beyond one line.
Best in class: a larger picture with a face camera that the face tab switches to, a slow idle (rendered at a few frames a
second, not every frame), small swatch pictures for hair styles, a randomise button, height and the new body choices from A1.

### B9. The rod held by co-op players was a beam (B, fixed here)
remote-players.js `fillRod` (shot coop-rod-before): the rod drawn for another player was 17 cm thick at the butt
and 7 cm at the tip, so a friend fishing carried a plank. Fixed on this branch: 6 cm at the grip and 2.2 cm at the tip, a
little stouter than your own rod so it reads at a distance (shot coop-rod-after).

### B10. Rain, night and the sun do nothing to the look (B)
character.js `updateSecondary` wet block (code; shots rain-dock, night-dock). The wet look is set only by water; standing in
a storm leaves the clothes dry and bright. Nobody in town reaches for an oilskin when it rains (townsfolk wear one outfit
for the year). At night nobody carries a lantern except the lamplighter's lamp posts.
Best in class: wet by rain over a minute, townsfolk and crew in rain gear in a storm, a lantern carried after dark on the
quay.

### B11. Sleeping aboard has no pose (B)
shipyard.js `sleepAboard`, cabins.js bunk spot (code). Sleeping aboard is a time skip (`market.sleep` or `state.sleep`): the
sailor never lies down, and there is no picture of it to judge. Best in class: a short lie-down on the bunk or the deck
under a blanket (a pose from charanim, the bunk spot from cabins.js), the fade over it, and waking with a stretch.

### C1. Walk, run and turn transitions (C)
character.js `ground` (code; walk-a, walk-b, run-a, run-b). Starts and stops are instant (the speed is 3.3 m/s in 0.13 s,
player.js WALK_ACC); the body leans a little but there is no anticipation step, no plant-and-turn when reversing, and the run
keeps the torso nearly upright (pitch up to 0.22 rad). The passing pose of the walk lifts both feet with toes pointed down,
which reads as floating at a side view (walk-b).

### C2. The creel and the belt gear clip the legs (C)
character.js `makeGeo` (creel, knife, coil) and `updateSecondary` creel spring, shots walk-a, run-*, dive-kick. The creel
swings into the thigh in a long stride and sticks out from the hip under water.

### C3. Colours are flat (C)
character.js `PALETTES` and looks-char.js `WARDROBE` colours. Shirts and shorts are single saturated colours with one
shade; there is no gradient from shoulder to hem, no darker inner side, no rim. The boats now carry painted wear and
the reef carries gradients; the people should match (vertex colour gradients cost nothing).

### C5. The diving kit looks like plastic (C)
character.js `makeGeo` (mask, snorkel, fins), shots maker-water, line-costumes-on, dive-*. A bright yellow mask frame with
a red snorkel tube reads as a modern holiday set beside the wool bathing costumes (which are good and in period). Wood or
brass rims, a leather strap, a cane or bone breathing tube and darker fins would fit the setting.

### C4. The pet (C, the best of the cast)
pet-model.js `buildPet`, pet.js (shots pet-*). The cat and the parrot are well made and well behaved for their size. In the shots the cat stood behind the mast (pet-cat) and the parrot on the
cabin top (pet-parrot); both read well. Small things: the cat does not react to the deck's heel or to rain, and nothing pets it (no hand on its back when you are close).

## What the character should look like here

The setting is a Caribbean-like sea in the age of sail: sun, salt, cotton and canvas, straw, tarred rope, oilskin in a
blow, bare feet on hot planks. The look to aim for is a stylised AA toon: Sea of Thieves' exaggerated proportions and
readable silhouettes, Wind Waker's clean face shading and big expressive hands, Ooblets' and A Short Hike's warmth, with
the wear of a working sailor. Concretely, at the play camera (6 to 10 m):
- the silhouette says who it is: a stocky fisher in slops and a sun hat, a tall chandler in a long waistcoat, a stooped old
  whaler with a pipe; the player's own choices change the silhouette, not just the colours;
- the face reads in one clean light shape, with eyes and brows large enough to show a mood at 8 m;
- cloth is layered (shirt under waistcoat under coat, a sash, a kerchief) and worn (salt, sun, patches), and loose parts
  move: coat skirts, shirt tails, the sash, long hair, the hat on its cord;
- feet stand on what is under them, on the dock, the deck, the sand and the steps; weight goes into every pull, cast and
  climb;
- people are busy: working, sitting, talking with their hands, sheltering from rain, carrying lanterns at night.
No modern gear: no rubber, no zips, no sunglasses, no printed T-shirts, no trainers. Masks and fins are allowed as they are
(the game's own diving kit), but should look hand-made (wood frame and glass, leather straps).

## Build plan: the character wave

Five agents, each owning files and functions that no Phase 8 first-wave agent and no other agent of this wave edits. The
photo agent (`wip/p8-photo`) owns the first-person views (camera.js first-person code and its own module): this wave does
not touch camera.js. The helm-seat agent (`wip/p8-helmseat`) owns the seated skipper: `poseSeated`, `SEAT`, `SEAT_DROP`,
`K_HOP.seat` and the `seat()` clip in character.js, and whatever it changes in ship.js and player.js for the seat. Nobody
in this wave edits those; the anim agent starts after helmseat is merged, or rebases on it.

| Agent | Model | Owns | Job (problems) |
|---|---|---|---|
| charbody | Opus | character.js geometry: `buildCharacter` except `updateSecondary`; `makeGeo`, `lookOf`, `PALETTES`, `HEAD`, `DIM`, `BUILDS`, the geometry builder; `restyle`; looks-char.js `LOOK_TABLE` and the `look` fields of `WARDROBE` | A1 proportions and builds plus height; A2 smooth face and hair normals; A6 per-item clothing shapes, layers and painted wear; B5 hair styles and hair bones; B6 hands; C2 creel and gear placement; C3 colour gradients; a third LOD (see budgets). The rig contract (bone names, origin, facing) stays, so player, remote, crew, town, rescues and rowing keep working; new bones are added at the end of the list |
| charanim | Opus | character.js `createAnimator` (all clips except `seat`) and `updateSecondary`; new `footplant.js` (leg IK to ground and deck) | A7 foot planting and a slower-looking walk; B1 context idles and reactions; B2 hat on its cord in the water; B3 landed-fish hold and clipping; B4 expressions and a talk loop (`rig.face.talk`); B7 spine flex, breathing turn, bubbles; B10 rain-wet; C1 starts, stops, turns. Adds `S.act` (a named action clip: 'sit', 'carry', 'haul', 'work:<kind>', 'talk', 'lantern') for the folk agent |
| charfolk | Opus | new `folk-acts.js` (work loops, props, benches, pairs talking, rain gear, lanterns, contact shadows as one instanced mesh); people-data.js; the small hooks in town.js `updateFolk`, villagers.js `updateVillage` and `updateAboard`, settlers.js walker update; town.js `FOLK` look fields; rescues.js `LOOKS`; settlers.js `SETTLERS[].look` | A4 work and talk; A5 distinct people (height, build, age, signature pieces through the new charbody options); B10 rain gear and lanterns. Until charanim lands `S.act` it poses over the animator after `anim.update`, as rowing.js does |
| charcrew | Sonnet | crew.js `pose*` functions and the remote rig drawing in `syncVisuals`; remote-players.js `animate` and `updateTools` | A3: co-op crewmates aboard run `createAnimator` with their station as the mode and the boat's heel, hands to rope and rail points by IK; villagers' station poses through the animator (with charfolk, through the hook in `updateAboard`); co-op spear and rod hold check |
| charmaker | Sonnet | char-ui.js | B8: a larger preview with a face camera, a slow idle in the preview (drawn at about 4 frames a second while open, never when closed), swatches, randomise, the new body and height choices as charbody adds them |

Order: charbody and charmaker start at once (charmaker against the current options, then adds the new ones); charanim
starts once wip/p8-helmseat is merged; charfolk starts at once with pose overlays and moves to `S.act` when charanim lands;
charcrew starts at once. Merge order: charcrew, charmaker, charbody, charanim, charfolk.

Rules for the wave, in addition to docs/PHASE8.md:
- One skinned mesh and one draw call per character stays (plus the shadow pass where shadows are on). No textures on
  people: vertex colours only, `makeToonMaterial`.
- The rig contract at the top of character.js stays; tests/char, tests/charlook, tests/swim, tests/crew, tests/avatars,
  tests/row, tests/town, tests/people and tests/living must still pass.
- Every new look option has a default, so old saves and old co-op look codes (`encodeLook`, 'c1...') still load; a new
  code version ('c2') is added only if the code must carry new fields, and decodes 'c1'.
- The sailing trace prints IDENTICAL (the character never feeds the boat).
- Screenshots: rerun `tests/charreview/*.mjs` before and after and put the pairs in the report.

### Budgets

Measured now (node, `rig.stats`): 7,050 to 8,050 triangles near, 2,650 to 3,740 far (beyond about 24 m), 38 bones, one
draw call each; a bathing costume adds a second geometry pair of the same size, swapped in, not added. The pet: cat about
1,700, parrot about 900. A Gullhaven view can hold the player, up to three co-op friends, up to 14 townsfolk and a few rescued
crew aboard: about 20 people.

| Item | Near (under 24 m) | Far (24 to 60 m) | Crowd (over 60 m, new) | Draw calls |
|---|---|---|---|---|
| The player and co-op friends | 12,000 | 4,000 | 1,200 | 1 each, plus shadow |
| Townsfolk, crew, settlers | 9,000 | 3,500 | 1,200 | 1 each; no shadow pass, one instanced contact-shadow mesh for all (1 call) |
| Props carried or worked (nets, barrels, lanterns) | 600 each | merged or hidden | hidden | merged into the person's mesh where they move with a hand, else one instanced mesh per kind |

Whole-view check: 20 people at the worst mix (6 near, 14 far) is about 120,000 triangles and about 25 draw calls (people,
their shadows, the contact shadows and prop instances), under 8 percent of the 1.7 M and 400 budget. Every agent runs
`tests/perf/views.mjs` before and after, at Gullhaven by day and at the home dock, and reports both.

## Small fixes on this branch

- remote-players.js `fillRod`: the co-op rod radius from 0.085 / 0.034 m to 0.03 / 0.011 m (B9). One line.

## Appendix: the pictures

All under `p8shots/character/`, 1280 x 720 at deviceScaleFactor 1.

Every name below is a `.png` of that name. The pictures themselves are not committed: the repository ignores `*.png`
(.gitignore) and the 84 of them come to 90 MB. They are in the review clone at
`/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/wt-charreview/p8shots/character/`,
and the scripts in `tests/charreview/` make them again. The contact sheet of all of them is committed as
`p8shots/character/sheet.jpg`.

- Maker: maker-body, maker-face, maker-clothes, maker-water.
- The player: stand-34, stand-back, walk-a, walk-b, run-a, run-b; helm-34, helm-side, helm-gamecam; deck-stand, deck-walk;
  row-a, row-b; fish-charge, fish-fight, fish-landed, fish-fight-close; swim-tread, swim-crawl-a, swim-crawl-b,
  swim-sprint; dive-kick, dive-hover, spear-draw, spear-draw-b; rain-dock, night-dock, night-helm.
- Scripted moves on a stand-in rig with the player's animator (no dock edge or seat under it, so the body sits in the sand
  or in the air): move-climb-20, -45, -70, move-hop-30, -60, move-sheet-0.
- Options: line-builds-skins, line-builds-back, line-builds-side, line-hair-front, line-hair-back, line-hats, line-tops-a,
  line-tops-b, line-tops-back, line-legs-feet, line-feet, line-neck, line-costumes, line-costumes-on, line-faces.
- Close-ups: face-front, face-34, face-side, face-beard, hands-open-grip, hand-close, foot-bare, foot-ropesandals,
  foot-reefshoes, foot-deckshoes, foot-quayboots, foot-none.
- Other people: coop-group, coop-close, coop-rod-before, coop-rod-after; town-morwenna, town-tam, town-jory, town-elowen,
  town-piran, town-demelza, town-street-wide, town-tavern-evening, town-talk, town-face; line-crew, line-settlers;
  pet-cat, pet-parrot, pet-with-player.

Gaps, said plainly: no picture of sleeping aboard (there is no pose to show, B11); the rowing shots (row-a, row-b) show the
seated sailor with the arms forward but no oars, and the toggle's answer was not captured, so rowing is not judged here;
the climb out and the sheet seat are judged on a stand-in rig, not in play; the co-op crew aboard (A3) and the rescued crew
at their stations are judged from the code and the line-up, not from a two-page co-op run; the wide street view
(town-street-wide) missed the street; run-stop was not taken (the first run's browser was killed for memory);
fish-fight-close is the close view of the landed pose (the camera moved in after the 'landed' state). The co-op pictures
before the rod fix (coop-group in the first run, a friend carrying a plank) were overwritten; coop-rod-before shows the
same thing.


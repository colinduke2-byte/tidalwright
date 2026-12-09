# Species data

Every creature in Tidewright is one entry in a data file in this folder. You add a species by writing data only: no
code. `fishrig.js` turns the data into a toon 3D animal (body, fins, legs, pattern, colours, swim animation) and
`sealife.js` turns the list into `SPECIES` for the rest of the game (fishing, the spear, the market, the journal).

```
species/
  reef.js kelp.js open.js deep.js wreck.js flats.js sharks-rays.js misc.js   species grouped by where they live
  batch1.js ... batch6.js     empty files, one per batch agent (already wired into index.js)
  caribbean.js                Phase 8: the Caribbean batch (the home sea's reef fish, snappers, groupers, grunts)
  farcoral.js                 Phase 8: Indo-Pacific species kept in the data but out of the home sea (see below)
  journal-notes.js            Phase 8: field journal entries (recognise it, what it does, Dr Quayle's note) by species id
  legacy.js                   Phase 8: old species ids -> stand-ins, applied to old saves when they load
  index.js                    collects every file; do not edit it to add species
  validate.mjs                the check: node species/validate.mjs
```

## Quick start

1. Add your entries to the file you were given (a `batchN.js`, or a group file). Copy an entry close to your animal.
2. Run `node species/validate.mjs batchN.js` until it says `No errors.` (warnings are worth reading too).
3. Look at it: `node tests/species/lineup.mjs new "ids=your-id,another-id&w=400&h=300"` writes
   `p4shots/species/lineup-new.png`. Compare with similar species so players can tell them apart.

A simple fish takes about fifteen lines:

```js
{
  id: 'bluetang', name: 'Regal blue tang', latin: 'Paracanthurus hepatus',
  zones: ['reef'], depth: [2, 40], time: 'day', rarity: 'common',
  size: [0.15, 0.31], weightK: 16, price: { base: 5, perKg: 30 },
  catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
  school: { size: [3, 5] }, behaviour: 'reef',
  facts: [
    'Regal blue tangs graze algae in small groups and dart into the coral when scared.',
    'A sharp blade on each side of the tail gives the family its other name: surgeonfish.',
  ],
  body: {
    plan: 'disc', deep: 0.78, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'emarginate',
    colors: { dorsal: '#1a3fbf', flank: '#2f62e0', belly: '#6f9cf2', fin: '#0e1a4e' }, tailColour: '#ffd21e',
    finColours: { pectoral: '#f4d23a' },
    pattern: [
      { type: 'stripes', at: [0.42], width: 0.2, colour: '#0b1030', to: 0.82 },
      { type: 'gradient', from: 0.86, to: 0.95, colour: '#ffd21e' },
    ],
  },
},
```

A palette swap of an existing species takes even less (see `like` below).

## Fields

All fields are required unless marked optional. Lengths are metres, weights kilograms.

| Field | Example | What it means |
|---|---|---|
| `id` | `'bluetang'` | Unique across every file. Lowercase letters, digits and `-`, 2 to 31 characters. Saves and the market use it: never rename one that has shipped. |
| `name` | `'Regal blue tang'` | Shown to the player. Sentence case: capital first, the rest lower case except proper names (`'California sheephead'`). |
| `latin` | `'Paracanthurus hepatus'` | Scientific name, shown in the encyclopedia. Use the real one. |
| `zones` | `['reef', 'wreck']` | Where it lives: `reef`, `kelp`, `open`, `deep`, `wreck`, `flats`. Spawning and the rod bite tables use it. |
| `depth` | `[2, 40]` | Depth range in metres below the surface, `[min, max]`, positive numbers. (The game also keeps the old swim band as `sp.depth = [-min, -max]` for sealife and fishing; `sp.depthM` holds the metres.) |
| `time` | `'day'` | When it is out: `day`, `night`, `dusk` (dawn and dusk), `any`. Day reef fish sleep on the reef at night (rarity.js). |
| `rarity` | `'common'` | `common`, `uncommon`, `rare`, `legendary`. Rare fish turn up about once an hour or two in their zone; `legendary` never spawns on its own and needs a condition in `rarity.js` (ask the lead), so do not use it in batches. |
| `size` | `[0.15, 0.31]` | Typical adult length `[min, max]` (nose to tail tip; carapace length for crabs, span for sea stars, bell width for jellies). The middle is the typical length; caught animals vary around it and a few trophies are bigger. Max at most 4 x min. |
| `weightK` | `16` | Weight factor: kg = weightK x length³. Bony fish 13 (slim 7-9, deep-bodied 15-20, round 30), sharks 6.5, rays 8-12, turtles 120, crabs 60, urchins and big shells 100-120, jellies 1.5. Check the typical weight the validator prints in warnings. |
| `price` | `{ base: 5, perKg: 30 }` | Market price in coins: `base + perKg x weight`, before freshness and the daily swing. A number means `perKg` only. `null` for species nobody can sell (protected, or not caught at all). Typical fresh fish: sardine 4, snapper 30, mahi-mahi 74, tuna 110-200, marlin 230. |
| `catch` | `{ spear: true, rod: true, hand: false, trap: false, lures: ['bait'] }` | How it is taken. `spear` thrown under water; `rod` bait and lures; `hand` picked up with E on the seabed (shells, urchins, sea cucumbers, crabs); `trap` crab and lobster pots (reserved: a later module builds traps). `lures`: the baits and lures it takes, favourite first, from `bait`, `spoon`, `popper`, `jig`, `plug` (or `{ bait: 1, jig: 1.3 }` with likings 0 to 2); `[]` when it is not caught on a rod. Optional: `jumps: true` (leaps when hooked), `weight` (share of rod bites, 0 to 2). |
| `school` | `{ size: [3, 5] }` or `null` | How many swim together. `null` for loners. Behaviour `school` needs it. |
| `behaviour` | `'reef'` | Who moves it and how; see the table below. |
| `protected` | `'Seahorses are protected. Watch it hold on with its tail.'` | Optional. A sentence shown when someone tries to take it, or `true` for the family default. A protected species has every catch method false and `price: null`. All mammals and turtles are protected (observe only). |
| `facts` | two or three sentences | For the encyclopedia. Short, plain, true, interesting: what it does, how it lives, how to find it. Each a sentence with a full stop, at most 170 characters, no exclamation marks. |
| `body` | `{ plan: 'disc', ... }` | What it looks like; see Body below. |
| `like` | `'snapper'` | Optional. Start from another species (any file) and change only what differs. Objects merge, lists are replaced. `id`, `name`, `latin` and `facts` must be its own. A palette or colours in `body` replace the base's colours. |
| `family` | `'bony'` | Optional; the plan sets it. `bony`, `shark`, `ray`, `turtle`, `cetacean`, `seal`, `squid`, `cephalopod`, `crustacean`, `mollusc`, `echinoderm`, `jelly`. Only bony fish are on the rod and in the market's price list by default. |
| `speed` | `[0.6, 1.8]` | Optional. Cruising and top speed in m/s; the default comes from the plan and the length. |
| `show` | `1.7` | Optional. Readability multiplier for small animals seen from the boat (the true length stays in `size`). Default from the length. |
| `detail` | `1` | Optional. Mesh detail: 0 tiny school fish (also gets a far version), 1 most animals, 2 big animals. Default from size and school. |
| `beh` | `{ above: 0.35 }` | Optional fine tuning of the sealife behaviour (keys: groups, count, radius, sep, sepK, pull, agility, near, turn, minWater, above, floor, site, leash, bow, arc, leap). Without `kind` it changes the defaults; with `kind` it replaces them. Most species need none. |

### Behaviours

| Key | Who runs it | For |
|---|---|---|
| `school` | sealife.js | Groups swimming together: sardines, snappers, jacks, tuna. |
| `reef` | sealife.js | Stays near a home on the bottom: clownfish, groupers, morays, butterflyfish. |
| `patrol` | sealife.js | A lone hunter on a wide loop: reef sharks. |
| `cruise` | sealife.js | A slow wanderer: turtles, rays, big fish, the whale shark. |
| `pod` | sealife.js | Social groups that ride the bow wave and surface: dolphins, seals, whales. |
| `reef-life` | reef-life.js | Visitors drawn on the home reefs (looks only). |
| `crawl` | reserved (Phase 4 module) | Walks the seabed: crabs, lobsters, hermit crabs, sea stars that move, sea cucumbers. |
| `sessile` | reserved | Stays put; picked up by hand: shells, urchins, clams. |
| `drift` | reserved | Drifts and pulses: jellies. |
| `hover` | reserved | Hangs near cover: seahorses, cuttlefish, frogfish. |
| `den` | reserved | Lives in a hole and pokes out: octopus, eels. |
| `burrow` | reserved | Buried in sand, eyes showing: buried rays, flounders, garden eels. |

`SPECIES` (exported by sealife.js) holds the species sealife swims: the first five behaviours. `ALL_SPECIES` holds
everything, and `speciesById(id)` finds any of them. Species with a reserved behaviour are in the data, the
encyclopedia and the lineup, but nothing spawns them until the module for that behaviour lands. Agent N builds hermit
crabs, octopus, seahorses, eels and buried rays; when it does, it may move a species (e.g. the seahorse, now `reef`) to
its own key.

## Body

Pick a **plan**, then change what differs. Everything below `plan` is optional.

```js
body: {
  plan: 'fusiform',                 // the body plan (table below)
  deep: 1.2, wide: 0.9,             // taller / fatter than the plan (multipliers)
  dorsal: 'spiny', pectoral: 'long', pelvic: 'small', anal: 'round',   // fin sets
  tail: 'lunate',                   // tail set
  finlets: true,                    // tuna-style finlets (finletColour: '#...')
  eye: 'big',                       // tiny, small, normal, big, huge, or { at, r, ang, col, pupil }
  eyeColour: '#ffd060',
  bill: true,                       // marlin bill, or { len, r, col }
  palette: 'silver',                // a starting palette (list below)
  colors: { dorsal: '#..', flank: '#..', belly: '#..', fin: '#..', tail: '#..' },   // override palette colours
  tailColour: '#ffd21e', finColours: { pectoral: '#f4d23a', dorsal: '#..' },
  line: [-0.3, 0.3, 0.12],          // where belly turns to flank and flank to back (heights -1..1) and how soft
  pattern: [ { type: 'bars', n: 5, colour: '#222' }, ... ],   // see Patterns
  parts: { legs: { len: 0.6 }, claws: false },   // change or remove a part (legs, claws, antennae, spines, star, arms, dorsal...)
  addFins: [ { t: 'spines', n: 12, len: 0.1, from: 0.4, to: 0.7 } ],   // extra parts
  swim: { freq: 2.0, amp: 0.08 },   // swim animation tweaks (mode, freq, amp, waves, head, start, pow, flap)
  curve: [[0, 0], [0.3, 90], [1, 300]],   // bend the spine (degrees down from straight back), e.g. a seahorse
}
```

Colours are `#rrggbb`. The back is `dorsal`, the sides `flank`, the underside `belly`. Real animals are countershaded
(dark back, pale belly); keep that unless the animal is known for something else.

### Body plans

| Plan | Family | For |
|---|---|---|
| `fusiform` | bony | Torpedo-shaped bony fish: snappers, bass, bonefish, jacks. |
| `tuna` | bony | Thick, fast ocean swimmers with a stiff body and a lunate tail: tuna, bonito. |
| `elongate` | bony | Long slim predators: barracuda, needlefish, wahoo. |
| `deep` | bony | Compressed, deep-bodied fish: permit, garibaldi, sheephead, grunts, groupers. |
| `disc` | bony | Round, very thin fish: butterflyfish, angelfish, tangs, the opah. |
| `eel` | bony | Long snake-like fish: morays, oarfish, conger eels. |
| `puffer` | bony | Round slow fish that row with their pectoral fins: pufferfish, porcupinefish (add `spines`). |
| `box` | bony | Boxy armoured fish: boxfish, cowfish, trunkfish. |
| `billfish` | bony | Marlin, sailfish, swordfish: a bill, a tall dorsal, a sickle tail. |
| `flatfish` | bony | Flounders and soles: flat, both eyes on top, a fin fringe all round. |
| `seahorse` | bony | Upright, horse head, curled tail (also pipefish with a gentler `curve`). |
| `shark` | shark | Sharks: pointed snout, tall first dorsal, long upper tail lobe. |
| `ray` | ray | Stingrays, eagle rays: a flat disc and a whip tail. |
| `manta` | ray | Manta and devil rays: long pointed wings. |
| `turtle` | turtle | Sea turtles. |
| `dolphin` | cetacean | Dolphins and small whales. |
| `whale` | cetacean | Great whales. |
| `seal` | seal | Seals and sea lions. |
| `squid` | squid | Squid. |
| `crab` | crustacean | Crabs: wide flat shell, two claws, four pairs of legs. |
| `lobster` | crustacean | Lobsters and crayfish: long body, tail fan, antennae, legs. |
| `shrimp` | crustacean | Shrimp and prawns. |
| `hermit` | crustacean | Hermit crabs in a spiral shell. |
| `conch` | mollusc | Big spiral shells: conchs, tritons, whelks. |
| `shell` | mollusc | Small rounded shells: cowries, clams, cockles (shape with `deep` and `wide`). |
| `urchin` | echinoderm | Sea urchins (spines: `parts: { spines: { n, len, w } }`). |
| `star` | echinoderm | Sea stars (`parts: { star: { n, len, w, h, tip } }`). |
| `cucumber` | echinoderm | Sea cucumbers. |
| `jelly` | jelly | Jellyfish: a pulsing bell and tentacles. |
| `octopus` | cephalopod | Octopus. |
| `cuttlefish` | cephalopod | Cuttlefish. |

To see every plan with its defaults: `node tests/species/lineup.mjs new "plans=1&cols=7&w=240&h=180" plans`.

### Fin sets and tails

- `dorsal`: `none`, `single`, `spiny` (spiny front, soft back), `long`, `low`, `arch`, `split` (tuna), `twin`
  (barracuda), `crest` (marlin), `sail` (sailfish), `banner` (Moorish idol streamer), `spines` (lionfish), `ribbon`
  (eels), `fan` (seahorse), `fringe` (flatfish), `shark`, `rear` (puffers)
- `pectoral`: `none`, `small`, `round`, `long`, `paddle`, `wing` (flying fish), `fan` (lionfish), `shark`
- `pelvic`: `none`, `small`, `long`, `shark`
- `anal`: `none`, `small`, `round`, `long`, `arch`, `falcate`, `mirror` (as tall as the dorsal), `rear`, `ribbon`, `shark`
- `tail`: `none`, `forked`, `deepfork`, `lunate`, `emarginate`, `rounded`, `heterocercal` (sharks), `fluke` (whales),
  `flat` (flatfish), or `{ kind, len, span, col }`
- Special plans (turtle, dolphin, whale, seal, squid, manta and every invertebrate) carry their own parts; change them
  with `parts` instead of fin sets.

Parts (in `addFins` or `parts`): `legs { from, to, n, len, w, drop, fan, flap }`, `claws { at, len, size, w, spread }`,
`antennae { len, w, sweep }`, `spines { n, len, w, from, to, top, tip }`, `star { n, len, w, h, tip, rot }`,
`arms { at, n, len, w, spread, club }`, and plain fins `{ t: 'dorsal', at, root, h, sweep, shape, elev, ang, col }`.
Positions are body fractions (0 nose, 1 tail root); sizes are ratios of the length.

### Palettes

`silver`, `blue`, `navy`, `green`, `olive`, `sand`, `brown`, `red`, `orange`, `yellow`, `royal`, `purple`, `pink`,
`black`, `white`, `grey`, `shark`, `deepsea`. Each sets dorsal, flank, belly and fin colours; `colors` overrides any.

### Patterns

At most one pattern of each slot (the validator says when two clash). Heights run from -1 (belly midline) through 0
(the side) to 1 (back midline); `from` / `to` are body fractions (0 nose, 1 tail root).

| Type | Slot | Fields (all optional except colour) | Looks like |
|---|---|---|---|
| `stripes` | stripes | `at: [h, ...]` (up to 4), `width`, `to` | Lines along the body: yellowtail, tuna, bonefish |
| `bars` | bars | `n`, `from`, `to`, `width` (0..1 of the spacing), `bottom`, `top` | Upright bars: groupers, marlin, lionfish |
| `saddle` | bars | `n`, `from`, `to`, `width`, `bottom` (default 0.3) | Dark saddles over the back: barracuda |
| `spots` | spots | `size` (ratio of length), `fill` (0..1), `from`, `to`, `bottom`, `top`, `jitter` | Dots: whale shark, calico bass, eagle ray |
| `scutes` | spots | `size`, `line`, `from`, `to`, `bottom`, `top` | Plates or big scales: turtles, tarpon |
| `bands` | bands | `at: [s, ...]` (up to 4), `width`, `edge`, `edgeColour`, `curve` | Rings round the body: clownfish, Moorish idol |
| `mask` | patch | `width`, `height` | A dark bar through the eye: butterflyfish |
| `patch` | patch | `at`, `around` (ratio of length down from the back), `size: [along, around]` | One oval patch: amberjack eye bar |
| `eyespot` | eyespot | `at`, `height`, `size`, `ring`, `ringColour` | A false eye near the tail |
| `gradient` | grad | `from`, `to`, `strength` | The body fades into another colour: yellow tail of a tang |
| `tips` | tip | `from` (0..1 of fin height) | Fin tips in another colour: blacktip shark, crab claws |
| `skin` | skin | `head`, `tail` | Head and tail in another colour: turtles |

The converted Phase 3 species also show the low-level form (`shape`, `fins`, `eye`, `color`, `swim` written out in
full); it works, but prefer plans, sets and patterns.

## Budgets and performance

- Triangles per animal: detail 0 at most 650 near and 280 far, detail 1 at most 1400, detail 2 at most 2400. Most fish
  are 600 to 1000. Spines, arms and legs cost the most.
- Load per species: animals in view x triangles at most 50,000 (big animals count twice for their shadow). Big
  schools must be small fish at detail 0.
- The validator prints a per-zone total; tell the lead if it warns. Every view must stay under 1.5 M triangles and
  400 draw calls (each species awake near the player is one or two draw calls).
- Translucency is not supported (jellies are drawn opaque and pale).

## For batch agents: the rules

1. You own exactly one file (`species/batchN.js`, given by the lead). Never edit another species file, `index.js`,
   `fishrig.js`, `sealife.js` or this README. If you need a new plan, fin set, palette or pattern, say so in your
   report instead of writing code.
2. Ids are unique across all files; check with the validator (another batch agent may pick the same animal: take a
   different one rather than renaming theirs).
3. Real animals, real latin names, true facts. Pick animals that fit the zones (`reef`, `kelp`, `open`, `deep`,
   `wreck`, `flats`) and that look different from what is there: different plan, palette or pattern.
4. Spread rarity: about 60% common, 30% uncommon, 10% rare. No `legendary`.
5. Mammals, turtles, seahorses, jellies and anything sensitive are `protected` with a plain message and `price: null`.
6. Anything caught needs a price that fits the market (look at similar species).
7. Run `node species/validate.mjs batchN.js` (no errors) and look at your animals with
   `node tests/species/lineup.mjs new "ids=a,b,c&w=320&h=240"`; fix any that look wrong or alike.
8. Report: the ids you added, the validator's last line, the lineup screenshot path, and anything you wanted but the
   format could not do.

## The far coral chain and the field journal (Phase 8)

- `farcoral.js` holds Indo-Pacific species (blacktip reef shark, humphead wrasse, emperor and regal angelfish, peacock hind,
  bluestripe snapper). `index.js` leaves them out of its default list, so nothing spawns, fishes, sells or lists them in
  the home sea, and exports them as `FAR_CORAL` for Phase 11. The validator and `tests/species/caribbean.mjs` still check them.
- When a species leaves the home sea, add `oldId: { to, name }` to `RENAMED_SPECIES` in `legacy.js`. `state.js` migrate then
  moves bag and hold items, best catches, journal pages, photos, aquarium fish and the scientist's requests to the new id.
- `journal-notes.js` rows are `id: [recognise, what it does, Dr Quayle's note]`. `index.js` puts them on the species as
  `journal`, and the journal page shows them under the facts.
- Catch rule: almost every fish and shark can be taken. Sharks are rod catch-and-release (`fight.js` rule `release`, data
  `rod: true`). Dolphins, whales, manatees, seals and turtles are protected and never caught.

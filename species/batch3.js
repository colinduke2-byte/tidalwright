// Batch file 3: one batch agent adds its species here (format: species/README.md; check: node species/validate.mjs).
// Only the agent assigned to this file edits it.
export default [
  // ---- crabs, lobsters, shrimps
  {
    id: 'dungeness', name: 'Dungeness crab', latin: 'Metacarcinus magister',
    zones: ['kelp', 'flats'], depth: [2, 60], time: 'any', rarity: 'common',
    size: [0.14, 0.23], weightK: 60, price: { base: 6, perKg: 24 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'Dungeness crabs bury themselves in sand with only their eyes showing, waiting for a meal to pass.',
      'Like all crabs they grow by shedding their shell, then hide until the new one hardens.',
    ],
    body: {
      plan: 'crab', colors: { dorsal: '#a8785a', flank: '#c8987a', belly: '#f2e4d0', fin: '#b8825e' }, eyeColour: '#14161a',
      pattern: [{ type: 'tips', colour: '#f4ead8', from: 0.82 }],
    },
  },
  {
    id: 'stonecrab', name: 'Florida stone crab', latin: 'Menippe mercenaria',
    zones: ['flats', 'reef'], depth: [1, 30], time: 'night', rarity: 'common',
    size: [0.1, 0.16], weightK: 75, price: { base: 12, perKg: 40 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'A stone crab can drop a claw to escape a predator and grows a new one over the next year or two.',
      'Its heavy black-tipped claws are strong enough to crack a conch shell.',
    ],
    body: {
      plan: 'crab', colors: { dorsal: '#8a4a38', flank: '#a85e46', belly: '#ecd8b8', fin: '#8a4a38' }, eyeColour: '#14161a',
      parts: { claws: { size: 0.33 } },
      pattern: [{ type: 'tips', colour: '#16100e', from: 0.7 }, { type: 'spots', size: 0.06, fill: 0.5, bottom: 0.2, colour: '#d8a888' }],
    },
  },
  {
    id: 'sallylightfoot', name: 'Sally lightfoot crab', latin: 'Grapsus grapsus',
    zones: ['reef', 'kelp'], depth: [0.5, 6], time: 'day', rarity: 'common',
    size: [0.07, 0.1], weightK: 55, price: { base: 2, perKg: 14 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: { size: [3, 8] }, behaviour: 'crawl',
    facts: [
      'Sally lightfoot crabs scuttle over wave-splashed rocks so quickly that they almost seem to skip.',
      'Young ones are dark to blend in with the rock; adults turn bright red and orange.',
    ],
    body: {
      plan: 'crab', colors: { dorsal: '#d8401e', flank: '#f06a28', belly: '#f8d8a0', fin: '#e85a24' }, eyeColour: '#14161a',
      pattern: [{ type: 'spots', size: 0.07, fill: 0.35, bottom: 0.1, colour: '#f8c840' }, { type: 'tips', colour: '#4a78c8', from: 0.78 }],
    },
  },
  {
    id: 'spidercrab', name: 'Japanese spider crab', latin: 'Macrocheira kaempferi',
    zones: ['deep'], depth: [50, 300], time: 'any', rarity: 'rare',
    size: [0.25, 0.4], weightK: 130, price: { base: 40, perKg: 20 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'The Japanese spider crab has the longest legs of any arthropod, spanning up to about three metres.',
      'It walks slowly over the cold seabed and feeds on dead animals and shellfish.',
    ],
    body: {
      plan: 'crab', deep: 0.9, colors: { dorsal: '#d6683a', flank: '#e48a52', belly: '#f4dcc0', fin: '#d6683a' }, eyeColour: '#14161a',
      parts: { legs: { len: 1.45, w: 0.07 }, claws: { len: 0.55 } },
      pattern: [{ type: 'spots', size: 0.05, fill: 0.5, bottom: 0.3, colour: '#f8f0e0' }, { type: 'bands', at: [0.5, 0.75], width: 0.05, colour: '#f8f0e0' }],
    },
  },
  {
    id: 'americanlobster', name: 'American lobster', latin: 'Homarus americanus',
    zones: ['kelp', 'deep'], depth: [4, 120], time: 'night', rarity: 'uncommon',
    size: [0.25, 0.5], weightK: 22, price: { base: 20, perKg: 28 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'The American lobster has one crusher claw for cracking shells and one slimmer claw for cutting.',
      'It turns red only when cooked; alive it is a dark greenish brown.',
    ],
    body: {
      plan: 'lobster', colors: { dorsal: '#3e4a34', flank: '#5a6244', belly: '#d8c8a4', fin: '#4a5238' }, eyeColour: '#14161a',
      parts: { antennae: { len: 0.8 } },
      addFins: [{ t: 'claws', at: 0.2, len: 0.3, size: 0.2, w: 0.05, spread: 0.5 }],
      pattern: [{ type: 'spots', size: 0.03, fill: 0.4, from: 0.3, to: 0.95, colour: '#8a5a2a' }, { type: 'tips', colour: '#b0623a', from: 0.7 }],
    },
  },
  {
    id: 'slipperlobster', name: 'Mediterranean slipper lobster', latin: 'Scyllarides latus',
    zones: ['reef', 'wreck'], depth: [4, 100], time: 'night', rarity: 'uncommon',
    size: [0.25, 0.45], weightK: 25, price: { base: 18, perKg: 28 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'A slipper lobster has no claws; its antennae are broad flat plates that look like shovels.',
      'It rests in rock crevices by day and comes out at night to prise open shellfish.',
    ],
    body: {
      plan: 'lobster', deep: 0.7, wide: 1.5, colors: { dorsal: '#8a4a3a', flank: '#a8644a', belly: '#e4cba8', fin: '#b0704c' }, eyeColour: '#14161a',
      parts: { claws: false, antennae: { len: 0.25, w: 0.12, sweep: 0.8 } },
      pattern: [{ type: 'spots', size: 0.05, fill: 0.4, from: 0.1, to: 0.8, colour: '#e8c890' }],
    },
  },
  {
    id: 'paintedcrayfish', name: 'Ornate rock lobster', latin: 'Panulirus ornatus',
    zones: ['reef'], depth: [1, 25], time: 'night', rarity: 'common',
    size: [0.25, 0.45], weightK: 14, price: { base: 15, perKg: 24 },
    catch: { spear: true, rod: false, hand: true, trap: true, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'The ornate rock lobster has banded blue-green legs and a patterned shell.',
      'Each year adults of this species walk and swim long distances across the seabed to breed.',
    ],
    body: {
      plan: 'lobster', colors: { dorsal: '#3f8a6a', flank: '#5aa882', belly: '#eadcb8', fin: '#4a9a78' }, eyeColour: '#14161a',
      finColours: { antennae: '#d8c070', legs: '#3a6ab0' },
      pattern: [{ type: 'bands', at: [0.55, 0.65, 0.75, 0.85], width: 0.025, colour: '#e8d070' }, { type: 'spots', size: 0.04, fill: 0.4, from: 0.25, to: 0.55, colour: '#f2e8a0' }],
    },
  },
  {
    id: 'bandedshrimp', name: 'Banded coral shrimp', latin: 'Stenopus hispidus',
    zones: ['reef', 'wreck'], depth: [2, 40], time: 'any', rarity: 'common',
    size: [0.04, 0.08], weightK: 8, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'reef', protected: 'Cleaner shrimps are protected. They keep the reef fish healthy.',
    facts: [
      'The banded coral shrimp sets up a cleaning station and waves its long white antennae to attract fish.',
      'Fish line up to have parasites picked from their skin, and the shrimp is never eaten.',
    ],
    body: {
      plan: 'shrimp', colors: { dorsal: '#d8281e', flank: '#e8402c', belly: '#f4d0c0', fin: '#f4f0e8' }, eyeColour: '#14161a',
      parts: { antennae: { len: 1.8 } },
      pattern: [{ type: 'stripes', at: [0.9], width: 0.18, colour: '#f4f0e8' }, { type: 'bands', at: [0.35, 0.65], width: 0.07, colour: '#f4f0e8' }],
    },
  },
  {
    id: 'cleanershrimp', name: 'Pederson cleaner shrimp', latin: 'Ancylomenes pedersoni',
    zones: ['reef'], depth: [1, 30], time: 'any', rarity: 'common',
    size: [0.03, 0.05], weightK: 8, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [1, 3] }, behaviour: 'reef', protected: 'Cleaner shrimps are protected. They keep the reef fish healthy.',
    facts: [
      'This tiny shrimp lives among the tentacles of a sea anemone and is untouched by its sting.',
      'It sways its body and antennae to tell fish it is open for cleaning.',
    ],
    body: {
      plan: 'shrimp', colors: { dorsal: '#8ab8c8', flank: '#a8d0d8', belly: '#e8f0f0', fin: '#a8d0d8' }, eyeColour: '#14161a',
      pattern: [{ type: 'spots', size: 0.07, fill: 0.35, colour: '#8a48b0' }, { type: 'stripes', at: [0.9], width: 0.1, colour: '#7a3aa0' }],
    },
  },
  {
    id: 'peacockmantis', name: 'Peacock mantis shrimp', latin: 'Odontodactylus scyllarus',
    zones: ['reef'], depth: [3, 40], time: 'day', rarity: 'uncommon',
    size: [0.1, 0.17], weightK: 14, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'den', protected: 'Mantis shrimps are protected, and this one punches hard enough to break glass.',
    facts: [
      'A peacock mantis shrimp strikes with its club in a fraction of a second, fast enough to boil the water around it.',
      'Its eyes see colours and polarised light that humans cannot.',
    ],
    body: {
      plan: 'shrimp', colors: { dorsal: '#18a870', flank: '#3ac080', belly: '#f08a3a', fin: '#e0402a' }, eyeColour: '#4ad0a0',
      addFins: [{ t: 'claws', at: 0.2, len: 0.1, size: 0.15, w: 0.03 }],
      pattern: [{ type: 'bands', at: [0.3, 0.5, 0.7], width: 0.05, colour: '#2a5ac8' }],
    },
  },
  {
    id: 'bluelegged', name: 'Blue-legged hermit crab', latin: 'Clibanarius tricolor',
    zones: ['flats', 'reef'], depth: [0.3, 8], time: 'any', rarity: 'common',
    size: [0.02, 0.04], weightK: 80, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [3, 8] }, behaviour: 'crawl', protected: 'Hermit crabs are protected here. Leave them to their shells.',
    facts: [
      'A hermit crab has a soft body and carries an empty snail shell as a portable home.',
      'When it outgrows its shell it hunts for a bigger one, and crabs sometimes queue to swap.',
    ],
    body: {
      plan: 'hermit', colors: { dorsal: '#3a6ac8', flank: '#5a88e0', belly: '#e8d8c0', fin: '#2e58b8' }, eyeColour: '#14161a',
      pattern: [{ type: 'bands', at: [0.2, 0.3], width: 0.04, colour: '#e8a028' }],
    },
  },
  {
    id: 'tigerprawn', name: 'Giant tiger prawn', latin: 'Penaeus monodon',
    zones: ['flats'], depth: [1, 30], time: 'night', rarity: 'common',
    size: [0.18, 0.3], weightK: 9, price: { base: 6, perKg: 30 },
    catch: { spear: false, rod: false, hand: true, trap: true, lures: [] },
    school: { size: [3, 6] }, behaviour: 'crawl',
    facts: [
      'The giant tiger prawn is one of the largest prawns in the world, striped like its namesake.',
      'It buries itself in mud by day and comes out to feed at night.',
    ],
    body: {
      plan: 'shrimp', colors: { dorsal: '#3a3a40', flank: '#6a6a6a', belly: '#d8c8b0', fin: '#6a6a6a' }, eyeColour: '#14161a',
      pattern: [{ type: 'bars', n: 8, from: 0.15, to: 0.95, width: 0.4, colour: '#d8a038' }],
    },
  },
  // ---- molluscs: bivalves and snails
  {
    id: 'giantclam', name: 'Giant clam', latin: 'Tridacna gigas',
    zones: ['reef'], depth: [1, 20], time: 'day', rarity: 'rare',
    size: [0.4, 1.0], weightK: 150, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'sessile', protected: 'Giant clams are protected. Admire the colours of its wavy lips.',
    facts: [
      'The giant clam is the largest living shellfish and can live for a hundred years or more.',
      'Tiny algae live in its bright mantle and feed it with sunlight, so it stays on shallow reefs.',
    ],
    body: {
      plan: 'shell', deep: 0.8, wide: 1.2, colors: { dorsal: '#d8cfb4', flank: '#e6dec8', belly: '#3a6ad0', fin: '#2a52b8' },
      pattern: [{ type: 'bands', at: [0.25, 0.4, 0.55, 0.7], width: 0.04, curve: 0.2, colour: '#b8ae90' }, { type: 'gradient', from: 0.1, to: 0.5, colour: '#2fa8a0', strength: 0.6 }],
    },
  },
  {
    id: 'bluemussel', name: 'Blue mussel', latin: 'Mytilus edulis',
    zones: ['kelp', 'flats'], depth: [0.3, 20], time: 'any', rarity: 'common',
    size: [0.05, 0.09], weightK: 55, price: { base: 1, perKg: 12 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: { size: [6, 20] }, behaviour: 'sessile',
    facts: [
      'Blue mussels cling to rocks in huge crowds with tough threads called byssus.',
      'Each one filters many litres of water a day, which keeps the shallows clear.',
    ],
    body: {
      plan: 'shell', deep: 0.7, wide: 0.7, colors: { dorsal: '#1a2448', flank: '#26346a', belly: '#6a6e92', fin: '#1a2448' },
      pattern: [{ type: 'bands', at: [0.3, 0.45, 0.6, 0.75], width: 0.025, curve: 0.2, colour: '#4a5280' }],
    },
  },
  {
    id: 'pacificoyster', name: 'Pacific oyster', latin: 'Magallana gigas',
    zones: ['flats', 'kelp'], depth: [0.3, 15], time: 'any', rarity: 'common',
    size: [0.08, 0.15], weightK: 90, price: { base: 2, perKg: 16 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: { size: [4, 12] }, behaviour: 'sessile',
    facts: [
      'Oysters glue themselves to rock or to each other and build reefs that shelter crabs and small fish.',
      'A single oyster can filter more than a bathtub of water in a day.',
    ],
    body: {
      plan: 'shell', deep: 0.6, wide: 0.9, colors: { dorsal: '#8a8474', flank: '#a8a290', belly: '#d8d4c4', fin: '#8a8474' },
      pattern: [{ type: 'bands', at: [0.3, 0.42, 0.55, 0.68], width: 0.04, curve: 0.3, colour: '#6e6858' }, { type: 'spots', size: 0.06, fill: 0.3, jitter: 0.5, colour: '#c8c4b0' }],
    },
  },
  {
    id: 'bayscallop', name: 'Bay scallop', latin: 'Argopecten irradians',
    zones: ['flats', 'kelp'], depth: [0.5, 20], time: 'any', rarity: 'common',
    size: [0.06, 0.09], weightK: 80, price: { base: 2, perKg: 22 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'sessile',
    facts: [
      'A scallop swims by clapping its two shells and squirting water out behind it.',
      'Along the edge of its shell it has a row of tiny blue eyes.',
    ],
    body: {
      plan: 'shell', deep: 0.75, wide: 1.05, colors: { dorsal: '#d8a070', flank: '#e8b888', belly: '#f4e4cc', fin: '#d8a070' },
      pattern: [{ type: 'stripes', at: [0.3, 0.1, -0.1], width: 0.1, colour: '#a8683e' }, { type: 'bars', n: 9, from: 0.2, to: 0.9, width: 0.25, colour: '#b8784a' }],
    },
  },
  {
    id: 'redabalone', name: 'Red abalone', latin: 'Haliotis rufescens',
    zones: ['kelp'], depth: [2, 30], time: 'night', rarity: 'uncommon',
    size: [0.15, 0.25], weightK: 70, price: { base: 20, perKg: 40 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'sessile',
    facts: [
      'An abalone clamps to the rock with one broad muscular foot and is very hard to pry loose.',
      'The inside of its shell is mother-of-pearl, and a row of holes lets water out.',
    ],
    body: {
      plan: 'shell', deep: 0.6, wide: 1.0, colors: { dorsal: '#a8482e', flank: '#c06040', belly: '#e8c4a8', fin: '#a8482e' },
      pattern: [{ type: 'spots', size: 0.05, fill: 0.5, from: 0.2, to: 0.7, bottom: 0.4, jitter: 0.3, colour: '#e8dcc0' }, { type: 'bands', at: [0.35, 0.55, 0.75], width: 0.04, curve: 0.2, colour: '#7a2e1c' }],
    },
  },
  {
    id: 'tigercowrie', name: 'Tiger cowrie', latin: 'Cypraea tigris',
    zones: ['reef'], depth: [1, 30], time: 'night', rarity: 'common',
    size: [0.08, 0.14], weightK: 100, price: { base: 4, perKg: 30 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'sessile',
    facts: [
      'A living cowrie covers its glossy shell with a fleshy mantle that it pulls back when it is disturbed.',
      'Cowrie shells were once used as money in many parts of the world.',
    ],
    body: {
      plan: 'shell', deep: 0.9, wide: 0.9, colors: { dorsal: '#d8c090', flank: '#e6d4a8', belly: '#f4ead0', fin: '#e6d4a8' },
      pattern: [{ type: 'spots', size: 0.06, fill: 0.7, from: 0.1, to: 0.9, bottom: 0.1, jitter: 0.6, colour: '#3a2418' }],
    },
  },
  {
    id: 'geographycone', name: 'Geography cone', latin: 'Conus geographus',
    zones: ['reef'], depth: [1, 30], time: 'night', rarity: 'uncommon',
    size: [0.08, 0.14], weightK: 90, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'sessile', protected: 'Cone snails are protected and their sting can kill. Do not touch it.',
    facts: [
      'A geography cone hunts small fish at night by firing a venomous harpoon from its mouth.',
      'It is one of the most dangerous snails in the world, and its venom has helped make new medicines.',
    ],
    body: {
      plan: 'conch', deep: 0.8, wide: 0.8, colors: { dorsal: '#d8bfa0', flank: '#e6d2b8', belly: '#f4e8d8', fin: '#c8a888' },
      pattern: [{ type: 'bands', at: [0.35, 0.6], width: 0.14, colour: '#5a3a2a' }, { type: 'spots', size: 0.04, fill: 0.5, jitter: 0.6, colour: '#7a5238' }],
    },
  },
  {
    id: 'tritontrumpet', name: 'Giant triton', latin: 'Charonia tritonis',
    zones: ['reef'], depth: [3, 40], time: 'night', rarity: 'uncommon',
    size: [0.25, 0.4], weightK: 80, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'sessile', protected: 'The giant triton is protected. It eats the crown-of-thorns starfish that harm reefs.',
    facts: [
      'The giant triton is one of the few animals that eats the crown-of-thorns starfish.',
      'People have blown through holes in its shell as a trumpet for thousands of years.',
    ],
    body: {
      plan: 'conch', wide: 0.85, colors: { dorsal: '#d8b890', flank: '#e6cba8', belly: '#f6e0c8', fin: '#d8b890' },
      pattern: [{ type: 'spots', size: 0.09, fill: 0.5, jitter: 0.3, colour: '#8a4a28' }, { type: 'bands', at: [0.4, 0.55, 0.7], width: 0.03, curve: 0.3, colour: '#a86a3a' }],
    },
  },
  {
    id: 'nautilus', name: 'Chambered nautilus', latin: 'Nautilus pompilius',
    zones: ['deep', 'reef'], depth: [60, 300], time: 'night', rarity: 'rare',
    size: [0.15, 0.22], weightK: 45, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'hover', protected: 'Nautiluses are protected. They are slow to breed and easily lost.',
    facts: [
      'The nautilus has hardly changed in hundreds of millions of years.',
      'It floats using gas in the chambers of its shell, and rises toward shallow water at night to feed.',
    ],
    body: {
      plan: 'conch', deep: 1.15, wide: 0.8, colors: { dorsal: '#f2e6d4', flank: '#f6ecdc', belly: '#f0dcc8', fin: '#e8d0b8' },
      pattern: [{ type: 'bars', n: 9, from: 0.15, to: 0.9, width: 0.45, bottom: -0.2, colour: '#c0602e' }],
    },
  },
  // ---- sea slugs
  {
    id: 'spanishdancer', name: 'Spanish dancer', latin: 'Hexabranchus sanguineus',
    zones: ['reef'], depth: [2, 40], time: 'night', rarity: 'uncommon',
    size: [0.2, 0.4], weightK: 20, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'crawl', protected: 'Sea slugs are protected. It tastes foul to fish anyway.',
    facts: [
      'The Spanish dancer is a giant sea slug that swims by rippling its bright red mantle like a skirt.',
      'Its eggs are laid in a spiral ribbon called a Spanish shawl.',
    ],
    body: {
      plan: 'cucumber', deep: 0.45, wide: 1.9, colors: { dorsal: '#d81e2a', flank: '#e8402e', belly: '#f08a60', fin: '#e8402e' },
      pattern: [{ type: 'gradient', from: 0.5, to: 1, colour: '#f06a38', strength: 0.6 }, { type: 'stripes', at: [0.85], width: 0.1, colour: '#f6e2a0' }],
    },
  },
  {
    id: 'chromodoris', name: 'Blue and gold nudibranch', latin: 'Chromodoris annae',
    zones: ['reef'], depth: [3, 30], time: 'day', rarity: 'common',
    size: [0.04, 0.07], weightK: 20, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'crawl', protected: 'Nudibranchs are protected. Look, but do not touch.',
    facts: [
      'Nudibranchs are sea slugs that have no shell and warn predators off with bright colours.',
      'Many eat sponges and keep the poisons from their food for their own defence.',
    ],
    body: {
      plan: 'cucumber', deep: 0.5, wide: 1.5, colors: { dorsal: '#2a58c8', flank: '#3a70e0', belly: '#6a90e0', fin: '#f2c82a' },
      addFins: [{ t: 'spines', n: 7, len: 0.28, w: 0.05, from: 0.6, to: 0.9, top: 0.6, tip: '#f6d040' }],
      pattern: [{ type: 'stripes', at: [-0.5, 0.3], width: 0.12, colour: '#f2c82a' }],
    },
  },
  {
    id: 'bluedragon', name: 'Blue dragon', latin: 'Glaucus atlanticus',
    zones: ['open'], depth: [0.1, 3], time: 'any', rarity: 'uncommon',
    size: [0.02, 0.04], weightK: 30, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [2, 8] }, behaviour: 'drift', protected: 'Do not touch it. A blue dragon stores stings from its prey.',
    facts: [
      'The blue dragon floats upside down on the surface by holding a bubble of air in its stomach.',
      'It eats the Portuguese man o\' war and keeps the stinging cells for itself.',
    ],
    body: {
      plan: 'cucumber', deep: 0.4, wide: 0.9, colors: { dorsal: '#d8e6f4', flank: '#3a78d8', belly: '#1a3a9a', fin: '#2e62d0' },
      addFins: [{ t: 'arms', at: 0.5, n: 6, len: 0.8, w: 0.07, spread: 1.0 }],
      pattern: [{ type: 'stripes', at: [0.2], width: 0.2, colour: '#8ab4f0' }],
    },
  },
  // ---- cephalopods
  {
    id: 'cuttlefish', name: 'Common cuttlefish', latin: 'Sepia officinalis',
    zones: ['kelp', 'flats'], depth: [3, 100], time: 'any', rarity: 'common',
    size: [0.2, 0.4], weightK: 12, price: { base: 6, perKg: 14 },
    catch: { spear: true, rod: true, hand: false, trap: true, lures: ['jig'] },
    school: null, behaviour: 'hover',
    facts: [
      'A cuttlefish changes colour and pattern in a flash, rippling dark bands across its body to stun prey.',
      'It floats using a porous inner shell called the cuttlebone.',
    ],
    body: {
      plan: 'cuttlefish', colors: { dorsal: '#6a5a44', flank: '#8a7a5e', belly: '#d8cfb8', fin: '#8a7a5e' }, eyeColour: '#2a2418',
      pattern: [{ type: 'bars', n: 7, from: 0.15, to: 0.85, width: 0.35, bottom: 0.1, colour: '#3a2e20' }, { type: 'spots', size: 0.04, fill: 0.4, jitter: 0.6, colour: '#d8cfb8' }],
    },
  },
  {
    id: 'reefsquid', name: 'Bigfin reef squid', latin: 'Sepioteuthis lessoniana',
    zones: ['reef', 'flats'], depth: [1, 100], time: 'dusk', rarity: 'common',
    size: [0.2, 0.35], weightK: 14, price: { base: 6, perKg: 16 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['jig', 'bait'] },
    school: { size: [4, 10] }, behaviour: 'school',
    facts: [
      'Reef squid swim in tidy groups and line up in formation, often with the biggest male at the front.',
      'The long fins along the sides of the body let them hover in place and back away from danger.',
    ],
    body: {
      plan: 'squid', deep: 1.1, colors: { dorsal: '#c8a898', flank: '#e6cdbc', belly: '#f6ece2', fin: '#e6cdbc' }, eyeColour: '#2a2a30',
      pattern: [{ type: 'spots', size: 0.03, fill: 0.5, jitter: 0.5, colour: '#a8605a' }],
    },
  },
  {
    id: 'humboldt', name: 'Humboldt squid', latin: 'Dosidicus gigas',
    zones: ['open', 'deep'], depth: [10, 300], time: 'night', rarity: 'common',
    size: [0.7, 1.5], weightK: 10, price: { base: 10, perKg: 8 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['jig', 'bait'] },
    school: { size: [3, 8] }, behaviour: 'school',
    facts: [
      'Humboldt squid hunt in packs at night and flash red and white as they signal to each other.',
      'They rise from deep water after dark to feed on fish near the surface.',
    ],
    body: {
      plan: 'squid', colors: { dorsal: '#7a1a2a', flank: '#a82e3a', belly: '#e8b8b0', fin: '#8a2030' }, eyeColour: '#e8dcb0',
    },
  },
  {
    id: 'giantpacificoctopus', name: 'Giant Pacific octopus', latin: 'Enteroctopus dofleini',
    zones: ['kelp', 'deep'], depth: [3, 200], time: 'night', rarity: 'uncommon',
    size: [0.6, 1.8], weightK: 7, price: { base: 14, perKg: 9 },
    catch: { spear: true, rod: false, hand: false, trap: true, lures: [] },
    school: null, behaviour: 'den',
    facts: [
      'The giant Pacific octopus is the largest octopus in the world, with a span of several metres.',
      'It has three hearts and blue blood, and it can squeeze through any gap larger than its beak.',
    ],
    body: {
      plan: 'octopus', wide: 1.1, colors: { dorsal: '#b83a22', flank: '#d45a38', belly: '#f0c8a8', fin: '#d45a38' }, eyeColour: '#e8c860',
      pattern: [{ type: 'spots', size: 0.07, fill: 0.5, jitter: 0.6, colour: '#f4d8c0' }],
    },
  },
  {
    id: 'blueringed', name: 'Blue-ringed octopus', latin: 'Hapalochlaena lunulata',
    zones: ['reef', 'flats'], depth: [0.5, 20], time: 'day', rarity: 'rare',
    size: [0.1, 0.2], weightK: 8, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'den', protected: 'The blue-ringed octopus is protected and deadly. Do not touch it.',
    facts: [
      'A blue-ringed octopus is as small as a golf ball but carries venom that can kill a person.',
      'When it is alarmed its yellow skin flashes bright blue rings.',
    ],
    body: {
      plan: 'octopus', colors: { dorsal: '#d8b05a', flank: '#e6c46e', belly: '#f2e2b0', fin: '#e6c46e' }, eyeColour: '#2a2a30',
      pattern: [{ type: 'spots', size: 0.08, fill: 0.55, jitter: 0.4, colour: '#2a6aff' }],
    },
  },
  // ---- echinoderms
  {
    id: 'redurchin', name: 'Red sea urchin', latin: 'Mesocentrotus franciscanus',
    zones: ['kelp'], depth: [1, 90], time: 'any', rarity: 'common',
    size: [0.1, 0.17], weightK: 110, price: { base: 4, perKg: 28 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'sessile',
    facts: [
      'Red sea urchins graze on kelp and can strip a whole forest if nothing keeps their numbers down.',
      'Sea otters and sheephead eat urchins, so where those animals live the kelp grows back.',
    ],
    body: { plan: 'urchin', colors: { dorsal: '#a8281e', flank: '#c03a28', belly: '#d86a50', fin: '#a8281e' }, parts: { spines: { len: 0.55, w: 0.025 } } },
  },
  {
    id: 'purpleurchin', name: 'Purple sea urchin', latin: 'Strongylocentrotus purpuratus',
    zones: ['kelp'], depth: [0.3, 40], time: 'any', rarity: 'common',
    size: [0.05, 0.09], weightK: 110, price: { base: 2, perKg: 22 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: { size: [4, 12] }, behaviour: 'sessile',
    facts: [
      'Purple sea urchins wear down hollows in the rock and sit in them to stay out of the surf.',
      'They hold bits of shell and seaweed over their spines like a hat.',
    ],
    body: { plan: 'urchin', colors: { dorsal: '#6a2a9a', flank: '#8a40b8', belly: '#a068c8', fin: '#6a2a9a' }, parts: { spines: { len: 0.4, w: 0.03, n: 90 } } },
  },
  {
    id: 'slatepencil', name: 'Slate pencil urchin', latin: 'Heterocentrotus mammillatus',
    zones: ['reef'], depth: [1, 30], time: 'night', rarity: 'common',
    size: [0.1, 0.15], weightK: 110, price: { base: 4, perKg: 25 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'sessile',
    facts: [
      'The slate pencil urchin has thick blunt spines shaped like crayons instead of needles.',
      'It wedges itself into reef crevices at night to graze algae and is hard to pull out.',
    ],
    body: { plan: 'urchin', colors: { dorsal: '#8a2a1e', flank: '#a83e2e', belly: '#c06a50', fin: '#8a2a1e' }, parts: { spines: { n: 24, len: 0.65, w: 0.09, tip: '#e8c8a8' } } },
  },
  {
    id: 'crownofthorns', name: 'Crown-of-thorns starfish', latin: 'Acanthaster planci',
    zones: ['reef'], depth: [1, 30], time: 'night', rarity: 'uncommon',
    size: [0.25, 0.4], weightK: 30, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'crawl', protected: 'Do not touch it. Its spines are venomous.',
    facts: [
      'This starfish eats living coral, and a swarm of them can strip a reef bare.',
      'Its body is covered in venomous spines that hurt for days.',
    ],
    body: {
      plan: 'star', colors: { dorsal: '#8a6aa8', flank: '#a88ac0', belly: '#e0b890', fin: '#8a6aa8' },
      parts: { star: { n: 15, len: 0.5, w: 0.12, h: 0.1, tip: '#d84a3a' } },
      addFins: [{ t: 'spines', n: 60, len: 0.12, w: 0.012, from: 0.3, to: 0.7, top: 0.5, tip: '#d84a3a' }],
      pattern: [{ type: 'spots', size: 0.05, fill: 0.4, jitter: 0.5, colour: '#c8603a' }],
    },
  },
  {
    id: 'bluelinckia', name: 'Blue sea star', latin: 'Linckia laevigata',
    zones: ['reef', 'flats'], depth: [1, 20], time: 'day', rarity: 'common',
    size: [0.15, 0.3], weightK: 20, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'crawl', protected: 'Sea stars are protected here. Leave it on the reef.',
    facts: [
      'The blue sea star can grow a whole new body from a single broken arm.',
      'It slides over the reef on hundreds of tiny tube feet, grazing on algae and film.',
    ],
    body: {
      plan: 'star', colors: { dorsal: '#2a6ac8', flank: '#3a82e0', belly: '#c8d8f0', fin: '#2a6ac8' },
      parts: { star: { n: 5, len: 0.5, w: 0.1, h: 0.07, tip: '#1a4a98' } },
      pattern: [{ type: 'spots', size: 0.04, fill: 0.2, jitter: 0.5, colour: '#1a4a98' }],
    },
  },
  {
    id: 'ochrestar', name: 'Ochre sea star', latin: 'Pisaster ochraceus',
    zones: ['kelp'], depth: [0.3, 30], time: 'any', rarity: 'common',
    size: [0.15, 0.3], weightK: 20, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'crawl', protected: 'Sea stars are protected here. Leave it on the rock.',
    facts: [
      'Ochre sea stars eat mussels, and by doing so stop mussels from crowding every other animal off the rocks.',
      'They may be purple, orange or brown, and they can live out of water through low tide.',
    ],
    body: {
      plan: 'star', colors: { dorsal: '#7a3a88', flank: '#a05aa8', belly: '#d8b8d0', fin: '#7a3a88' },
      parts: { star: { n: 5, len: 0.5, w: 0.15, h: 0.08, tip: '#5a2a68' } },
      pattern: [{ type: 'spots', size: 0.04, fill: 0.35, jitter: 0.4, colour: '#e8d8e0' }],
    },
  },
  {
    id: 'featherstar', name: 'Feather star', latin: 'Oxycomanthus bennetti',
    zones: ['reef'], depth: [2, 40], time: 'night', rarity: 'common',
    size: [0.15, 0.3], weightK: 10, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'sessile', protected: 'Feather stars are protected. Their delicate arms break easily.',
    facts: [
      'A feather star perches on a coral head at night and spreads its feathery arms to catch drifting food.',
      'It can crawl or even swim by waving its arms in turn if it needs to move.',
    ],
    body: {
      plan: 'star', colors: { dorsal: '#f2d02a', flank: '#f8e060', belly: '#f8f0b0', fin: '#f2d02a' },
      parts: { star: { n: 12, len: 0.5, w: 0.05, h: 0.04, tip: '#f8f4d0' } },
      pattern: [{ type: 'bands', at: [0.5], width: 0.15, colour: '#8a5a1e' }],
    },
  },
  {
    id: 'pineapplecucumber', name: 'Prickly redfish', latin: 'Thelenota ananas',
    zones: ['reef'], depth: [3, 30], time: 'any', rarity: 'uncommon',
    size: [0.35, 0.7], weightK: 15, price: { base: 8, perKg: 10 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: [] },
    school: null, behaviour: 'crawl',
    facts: [
      'The prickly redfish is one of the biggest sea cucumbers, covered in fleshy star-shaped spikes.',
      'It sweeps up sand with its feathery mouth tentacles and eats the tiny food in it.',
    ],
    body: {
      plan: 'cucumber', colors: { dorsal: '#d8662a', flank: '#e07a38', belly: '#f0c898', fin: '#d8662a' },
      addFins: [{ t: 'spines', n: 40, len: 0.12, w: 0.06, from: 0.15, to: 0.85, top: 0.6, tip: '#f8d048' }],
      pattern: [{ type: 'spots', size: 0.06, fill: 0.4, jitter: 0.6, colour: '#f0b050' }],
    },
  },
  // ---- jellies
  {
    id: 'lionsmane', name: 'Lion\'s mane jellyfish', latin: 'Cyanea capillata',
    zones: ['kelp', 'open'], depth: [0.5, 40], time: 'any', rarity: 'uncommon',
    size: [0.3, 0.8], weightK: 1.5, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'drift', protected: 'Do not touch it. Its long tentacles sting.',
    facts: [
      'The lion\'s mane is the largest jellyfish, with tentacles that can trail longer than a blue whale.',
      'Its tentacles hang in a thick mane and catch small fish and other jellies.',
    ],
    body: {
      plan: 'jelly', colors: { dorsal: '#c0401e', flank: '#d86a30', belly: '#f0a860', fin: '#a8281a' },
      pattern: [{ type: 'bands', at: [0.2, 0.4, 0.6], width: 0.08, colour: '#e8a050' }],
    },
  },
  {
    id: 'combjelly', name: 'Sea walnut', latin: 'Mnemiopsis leidyi',
    zones: ['open', 'flats'], depth: [0.2, 20], time: 'night', rarity: 'common',
    size: [0.05, 0.1], weightK: 1.2, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [6, 20] }, behaviour: 'drift', protected: 'Leave it to drift. It is soft and breaks at a touch.',
    facts: [
      'A sea walnut is a comb jelly: it swims with eight rows of tiny hairs that shimmer like rainbows.',
      'It is not a true jellyfish and has no sting, but it eats huge numbers of tiny animals.',
    ],
    body: {
      plan: 'jelly', deep: 1.2, wide: 0.8, colors: { dorsal: '#d4e6ec', flank: '#e2f0f4', belly: '#f0f8fa', fin: '#d4e6ec' },
      parts: { tentacles: false },
      pattern: [{ type: 'bands', at: [0.15, 0.3, 0.45, 0.6], width: 0.04, colour: '#a8d8e8' }],
    },
  },
];

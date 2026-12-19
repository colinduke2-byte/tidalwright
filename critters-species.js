// Encyclopedia entries for the critters (critters.js) and the named friends (guides.js), in the species data format of
// species/README.md (agent A). Pure data: no three.js, safe to import from node.
// Behaviour keys are the ones reserved for modules other than sealife.js (crawl, den, hover), so sealife never spawns
// or lets anyone catch these; critters.js draws them. To list them in the encyclopedia, add this array as a group in
// species/index.js (import critters from '../critters-species.js'; GROUPS.critters = critters).
// The buried rays in critters.js are the existing 'stingray' species; the guide animals in guides.js are the existing
// 'turtle', 'dolphin' and 'giantsquid' species (the squid drawn small) and a seabird.
const NO_CATCH = { spear: false, rod: false, hand: false, trap: false, lures: [] };

export default [
  {
    id: 'hermitcrab', name: 'Hermit crab', latin: 'Dardanus megistos',
    zones: ['reef', 'flats', 'wreck'], depth: [0.5, 12], time: 'any', rarity: 'common',
    size: [0.05, 0.12], price: null, catch: NO_CATCH, school: null, behaviour: 'crawl', protected: true,
    facts: [
      'A hermit crab lives in an empty snail shell and must find a bigger one as it grows.',
      'When a big shell turns up, crabs line up by size and swap down the line, each taking the shell the one before it left.',
      'Startle one and it pulls back into its shell and shuts the door with its big claw.',
    ],
    body: { plan: 'hermit', colors: { dorsal: '#c84a2c', flank: '#e8774a', belly: '#f4d6b8', fin: '#e8774a' } },
  },
  {
    id: 'dayoctopus', name: 'Day octopus', latin: 'Octopus cyanea',
    zones: ['reef', 'kelp', 'wreck'], depth: [1, 25], time: 'any', rarity: 'uncommon',
    size: [0.3, 0.8], price: null, catch: NO_CATCH, school: null, behaviour: 'den', protected: true,
    facts: [
      'An octopus can change the colour and the texture of its skin in a moment to match the rock it sits on.',
      'Frightened, it flashes pale, squirts a cloud of ink and jets away backwards.',
      'Octopuses collect shells and shiny things and pile them at the door of their den.',
    ],
    body: { plan: 'octopus', colors: { dorsal: '#8a5a44', flank: '#a06a50', belly: '#d8b8a0', fin: '#a06a50' } },
  },
  {
    id: 'seahorse', name: 'Longsnout seahorse', latin: 'Hippocampus reidi',
    zones: ['flats', 'reef'], depth: [0.8, 8], time: 'any', rarity: 'rare',
    size: [0.1, 0.17], price: null, catch: NO_CATCH, school: null, behaviour: 'hover', protected: true,
    facts: [
      'A seahorse holds on to seagrass with its tail and sways with it, which makes it very hard to spot.',
      'Seahorse pairs greet each other with a little dance at dawn.',
      'It is the father who carries the eggs, in a pouch on his belly.',
    ],
    body: { plan: 'seahorse', colors: { dorsal: '#a88a3a', flank: '#c8a848', belly: '#e8d690', fin: '#e8d690' } },
  },
  {
    id: 'greenmoray', name: 'Green moray', latin: 'Gymnothorax funebris',
    zones: ['reef', 'kelp'], depth: [2, 25], time: 'any', rarity: 'common',
    size: [1.2, 1.8], price: null, catch: NO_CATCH, school: null, behaviour: 'den', protected: true,
    facts: [
      'A moray opens and closes its mouth all the time to pump water over its gills. It is breathing, not threatening.',
      'Put your face close to its hole and it may lunge out at you.',
      'The green colour is a yellow slime over blue skin.',
    ],
    body: { plan: 'eel', colors: { dorsal: '#3e5a2a', flank: '#5a7a34', belly: '#7a9440', fin: '#4a6a2e' } },
  },
  {
    id: 'cleanershrimp', name: 'Cleaner shrimp', latin: 'Lysmata amboinensis',
    zones: ['reef'], depth: [3, 20], time: 'any', rarity: 'uncommon',
    size: [0.04, 0.06], price: null, catch: NO_CATCH, school: null, behaviour: 'crawl', protected: true,
    facts: [
      'Cleaner shrimp run a cleaning station: big fish come and wait their turn to have parasites picked off.',
      'Hover still beside a station and a shrimp may climb onto your hand and clean your fingers.',
    ],
    body: { plan: 'shrimp', colors: { dorsal: '#e83a2a', flank: '#f06a4a', belly: '#fff2e8', fin: '#fff2e8' } },
  },
  {
    id: 'cleanerwrasse', name: 'Cleaner wrasse', latin: 'Labroides dimidiatus',
    zones: ['reef'], depth: [2, 20], time: 'day', rarity: 'common',
    size: [0.08, 0.12], price: null, catch: NO_CATCH, school: null, behaviour: 'hover', protected: true,
    facts: [
      'A little blue fish with a black stripe that dances to tell big fish the cleaning station is open.',
      'Even sharks and groupers hold still and open their mouths for it.',
    ],
    body: { plan: 'fusiform', colors: { dorsal: '#2a6fe0', flank: '#3fa8ff', belly: '#d8f0ff', fin: '#3fa8ff' },
      pattern: [{ type: 'stripes', at: [0], width: 0.06, colour: '#101820' }] },
  },
  {
    id: 'batfish', name: 'Longfin batfish', latin: 'Platax teira',
    zones: ['reef', 'wreck'], depth: [3, 30], time: 'any', rarity: 'uncommon',
    size: [0.35, 0.55], price: null, catch: NO_CATCH, school: null, behaviour: 'hover', protected: 'Batfish are curious friends of divers. Let it swim on.',
    facts: [
      'Batfish are famously curious and will tag along with a diver for minutes at a time.',
      'Young ones have huge fins and drift like dead leaves.',
    ],
    body: { plan: 'disc', deep: 1.15, colors: { dorsal: '#9a968a', flank: '#d6d2c6', belly: '#eeeae0', fin: '#3a3a36' },
      pattern: [{ type: 'bars', from: 0.1, to: 0.24, n: 2, width: 0.5, colour: '#2c2c28' }] },
  },
  {
    id: 'nassaugrouper', name: 'Nassau grouper', latin: 'Epinephelus striatus',
    zones: ['reef'], depth: [3, 30], time: 'any', rarity: 'uncommon',
    size: [0.7, 1.1], price: null, catch: NO_CATCH, school: null, behaviour: 'hover', protected: 'This grouper knows you. Let it swim on.',
    facts: [
      'Groupers each keep a home cave on the reef and come back to it for years.',
      'A grouper that gets used to a diver will follow them around like a dog.',
    ],
    body: { plan: 'deep', deep: 0.85, colors: { dorsal: '#7a6450', flank: '#b49a7c', belly: '#e4d6c0', fin: '#8a7258' },
      pattern: [{ type: 'bars', from: 0.2, to: 0.85, n: 5, width: 0.35, colour: '#5a4636' }] },
  },
  // Phase 12 task 1.5: two animals for the far coral chain. Nothing at home spawns them (they are not in the home species list).
  {
    id: 'coconutcrab', name: 'Coconut crab', latin: 'Birgus latro',
    zones: ['flats'], depth: [0.3, 3], time: 'night', rarity: 'rare',
    size: [0.25, 0.4], price: null, catch: NO_CATCH, school: null, behaviour: 'crawl', protected: 'Coconut crabs are protected here. Leave it to climb its palm.',
    facts: [
      'The coconut crab is the largest land crab and can live for sixty years. It climbs palms at night.',
      'It tears open fallen coconuts with its claws, and it can lift a heavy weight.',
      'Young crabs live in small shells and hide in the sand until they grow too big for them.',
    ],
    body: { plan: 'crab', colors: { dorsal: '#5a3a82', flank: '#7a4a9a', belly: '#c8a0b8', fin: '#8a5aa4' },
      pattern: [{ type: 'spots', size: 0.05, fill: 0.3, from: 0.2, to: 0.9, bottom: 0.2, colour: '#d6784a' }] },
  },
  {
    id: 'flutedclam', name: 'Fluted giant clam', latin: 'Tridacna squamosa',
    zones: ['reef'], depth: [1, 15], time: 'day', rarity: 'uncommon',
    size: [0.25, 0.4], price: null, catch: NO_CATCH, school: null, behaviour: 'sessile', protected: 'Giant clams are protected. Admire the colours of its wavy lips.',
    facts: [
      'The fluted giant clam has deep, scaly ridges on its shell and a wavy mantle in blue, green or gold.',
      'It sits in one place for life. Its mantle holds tiny algae that make food from sunlight.',
    ],
    body: { plan: 'shell', deep: 0.8, wide: 1.2, colors: { dorsal: '#e2d8c0', flank: '#ece4d0', belly: '#2fa890', fin: '#3aa0c8' },
      pattern: [{ type: 'bands', at: [0.25, 0.4, 0.55, 0.7], width: 0.05, curve: 0.2, colour: '#bcb298' }, { type: 'gradient', from: 0.1, to: 0.5, colour: '#3a70d0', strength: 0.5 }] },
  },
  // Phase 13 task 1.4: an animal for the cold north. Nothing at home spawns it (it is not in the home species list).
  {
    id: 'kingcrab', name: 'Red king crab', latin: 'Paralithodes camtschaticus',
    zones: ['deep', 'kelp'], depth: [8, 200], time: 'any', rarity: 'uncommon',
    size: [0.15, 0.24], weightK: 110, price: { base: 30, perKg: 26 }, catch: { ...NO_CATCH, trap: true }, trapRegions: ['north'], school: null, behaviour: 'crawl',
    facts: [
      'The red king crab is a giant of the cold sea: its legs can span well over a metre.',
      'It was brought to the Barents Sea in the 1960s, and it has spread along the coast of Norway since then.',
      'Spines cover its shell and legs, and it is red-brown only until it is cooked, when it turns bright red.',
    ],
    body: { plan: 'crab', deep: 1.2, colors: { dorsal: '#8a3a2a', flank: '#a8503a', belly: '#e8d0b8', fin: '#8a3a2a' }, eyeColour: '#14161a',
      shape: { at: [0, 0.15, 0.4, 0.7, 1], depth: [0.1, 0.26, 0.31, 0.26, 0.09], width: [0.55, 1.15, 1.35, 1.05, 0.45], belly: 0.35, sq: 2.0 },
      parts: { legs: { len: 0.5, w: 0.1 }, claws: { len: 0.36, size: 0.3, w: 0.09 } },
      addFins: [{ t: 'spines', n: 16, len: 0.045, w: 0.02, from: 0.2, to: 0.85, top: true }],
      pattern: [{ type: 'spots', size: 0.05, fill: 0.5, bottom: 0.2, colour: '#d8a888' }, { type: 'tips', colour: '#e8d4b8', from: 0.85 }] },
  },
];

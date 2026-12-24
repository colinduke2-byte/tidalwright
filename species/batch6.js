// Batch file 6: one batch agent adds its species here (format: species/README.md; check: node species/validate.mjs).
// Only the agent assigned to this file edits it.
// Marine mammals, sea turtles and sea snakes (all protected, observe only), then oddities and night life.
const NO = { spear: false, rod: false, hand: false, trap: false, lures: [] };
export default [
  // ---- marine mammals ----
  {
    id: 'sealion', name: 'California sea lion', latin: 'Zalophus californianus',
    // cold water only (Phase 9: Colin, the home sea is Caribbean); was kelp and reef
    zones: ['kelp'], depth: [1, 12], time: 'any', rarity: 'common',
    size: [1.6, 2.4], weightK: 20, price: null, catch: NO,
    school: { size: [2, 3] }, behaviour: 'pod', protected: 'Sea lions are protected. Let them play and keep your spear down.',
    facts: [
      'Sea lions have small ear flaps and walk on land on their long front flippers.',
      'They bark loudly, dive after fish and love to swirl around divers out of curiosity.',
    ],
    body: {
      plan: 'seal',
      shape: { at: [0, 0.03, 0.075, 0.12, 0.17, 0.25, 0.36, 0.48, 0.64, 0.8, 0.93, 1], depth: [0.034, 0.052, 0.07, 0.092, 0.108, 0.144, 0.186, 0.176, 0.148, 0.112, 0.07, 0.044],
        width: [0.038, 0.056, 0.071, 0.09, 0.102, 0.136, 0.17, 0.168, 0.15, 0.116, 0.07, 0.046], centre: [-0.01, -0.007, -0.003, 0.004, 0.003, 0, -0.004, -0.003, 0, 0.002, 0.003, 0.003], belly: 0.5 },
      fins: [{ t: 'pectoral', at: 0.4, root: 0.08, h: 0.25, sweep: 0.45, elev: -40, ang: -35, shape: 'round', flap: 1 }],   // (drawn by sealrig.js)
      tail: { kind: 'forked', len: 0.13, span: 0.12 }, eye: { at: 0.1, r: 0.0095, ang: 26, col: '#15110e' },
      color: { dorsal: '#5a4230', flank: '#77583f', belly: '#8d6d4e', fin: '#3b2d22', muzzle: '#8a6c50', chin: '#7d6047', line: [-0.45, 0.15, 0.2] },
      swim: { mode: 'lateral', freq: 1.3, amp: 0.035, waves: 0.6, head: 0.03, start: 0.4, pow: 2, flap: [0.7, 0, 0, 0.5] },
    },
  },
  {
    id: 'orca', name: 'Killer whale', latin: 'Orcinus orca',
    zones: ['open', 'deep'], depth: [2, 12], time: 'any', rarity: 'rare',
    size: [5.5, 8.5], weightK: 14, price: null, catch: NO,
    school: { size: [3, 4] }, behaviour: 'pod', protected: 'Killer whales are protected. Stay well back and watch.',
    facts: [
      'Killer whales are the largest dolphins, and they hunt in family pods that pass skills from mother to calf.',
      'A tall black fin, a white patch behind each eye and a pale chin make them easy to know.',
    ],
    body: {
      plan: 'dolphin', deep: 1.1, wide: 1.1, parts: { dorsal: { at: 0.42, root: 0.13, h: 0.165, sweep: 0.6 } },   // (one tall fin: a 'dorsal' set would be added to the plan's own)
      colors: { dorsal: '#14171c', flank: '#1c2026', belly: '#f2f4f4', fin: '#14171c' },
      pattern: [
        { type: 'patch', at: 0.2, around: 0.2, size: [0.09, 0.05], colour: '#f2f4f4' },
        { type: 'saddle', n: 1, from: 0.52, to: 0.68, width: 1, bottom: 0.3, colour: '#737a83' },
      ],
    },
  },
  {
    id: 'spinner', name: 'Spinner dolphin', latin: 'Stenella longirostris',
    zones: ['open', 'reef'], depth: [1.5, 10], time: 'day', rarity: 'common',
    size: [1.5, 2.0], weightK: 14, price: null, catch: NO,
    school: { size: [6, 8] }, behaviour: 'pod', protected: 'Dolphins are protected. Watch them spin; do not spear them.',
    facts: [
      'Spinner dolphins leap and twirl several times in the air before they splash down.',
      'They rest in shallow bays by day and head out to deep water at dusk to feed on lanternfish.',
    ],
    body: {
      plan: 'dolphin', deep: 0.85, wide: 0.8,
      colors: { dorsal: '#4d5660', flank: '#a4acb2', belly: '#f2f0ea', fin: '#3e464e' },
      pattern: [{ type: 'stripes', at: [0.15], width: 0.12, colour: '#2e353c', to: 0.7 }],
    },
    beh: { kind: 'pod', groups: 1, count: 6, radius: 6, sep: 2, sepK: 2, pull: 0.5, agility: 2.4, near: [9, 14], turn: 1.2, minWater: 3 },
  },
  {
    id: 'porpoise', name: 'Harbour porpoise', latin: 'Phocoena phocoena',
    zones: ['kelp'], depth: [1, 8], time: 'any', rarity: 'common',
    size: [1.4, 1.8], weightK: 15, price: null, catch: NO,
    school: { size: [2, 3] }, behaviour: 'pod', protected: 'Porpoises are protected and shy. Let them go about their day.',
    facts: [
      'The harbour porpoise is small and shy, with a blunt face and a low triangular fin.',
      'It rolls at the surface without leaping, so a quiet sea is the best time to spot one.',
    ],
    body: {
      plan: 'dolphin', deep: 0.9, wide: 0.9, parts: { dorsal: { at: 0.44, root: 0.13, h: 0.055, sweep: 0.5, shape: 'tri' } }, eye: 'small',
      colors: { dorsal: '#3a4048', flank: '#7c8288', belly: '#eceeee', fin: '#33383e' },
    },
    beh: { kind: 'pod', groups: 1, count: 2, radius: 4, sep: 2, sepK: 2, pull: 0.3, agility: 1.4, near: [12, 24], turn: 0.8, minWater: 2.5, bow: false },
  },
  {
    id: 'spermwhale', name: 'Sperm whale', latin: 'Physeter macrocephalus',
    zones: ['deep', 'open'], depth: [8, 40], time: 'any', rarity: 'uncommon',
    size: [11, 16], weightK: 12, price: null, catch: NO,
    school: null, behaviour: 'pod', protected: 'Sperm whales are protected. Keep clear and listen.',
    facts: [
      'The sperm whale has the biggest brain of any animal and a huge square head.',
      'It dives for an hour or more to hunt squid in the dark, clicking loudly as it goes.',
    ],
    body: {
      plan: 'whale', dorsal: 'none',
      shape: { at: [0, 0.03, 0.08, 0.2, 0.4, 0.62, 0.82, 1], depth: [0.1, 0.17, 0.21, 0.22, 0.19, 0.12, 0.06, 0.035], width: [0.08, 0.14, 0.17, 0.18, 0.16, 0.1, 0.045, 0.03], centre: [-0.02, -0.02, -0.005, 0, 0, 0, 0, 0], belly: 0.5 },
      colors: { dorsal: '#4a5058', flank: '#5c636a', belly: '#9aa0a2', fin: '#4a5058' },
    },
    speed: [1.5, 2.8],
    beh: { bow: false, agility: 0.35, turn: 0.15, near: [60, 90], arc: { T: 9, base: -3.6, every: [8, 20] } },   // (a great whale: slow to turn, no bow rider)
  },
  {
    id: 'bluewhale', name: 'Blue whale', latin: 'Balaenoptera musculus',
    zones: ['open', 'deep'], depth: [3, 15], time: 'day', rarity: 'rare',
    size: [19, 27], weightK: 3.2, price: null, catch: NO,
    school: null, behaviour: 'pod', protected: 'The blue whale is protected. Give it all the room it wants.',
    facts: [
      'The blue whale is the biggest animal that has ever lived, longer than three buses.',
      'It eats tiny krill, up to several tonnes a day, and its call is among the loudest in the sea.',
    ],
    body: {
      plan: 'whale',   // long and slim, a broad flat head like the bow of a boat, small flippers, a stub of a fin far back
      shape: { at: [0, 0.03, 0.08, 0.15, 0.24, 0.36, 0.5, 0.64, 0.77, 0.89, 1], depth: [0.018, 0.045, 0.073, 0.102, 0.126, 0.136, 0.128, 0.104, 0.074, 0.046, 0.03],
        width: [0.036, 0.078, 0.108, 0.125, 0.134, 0.138, 0.127, 0.098, 0.062, 0.034, 0.022], centre: [0.004, -0.002, -0.006, -0.008, -0.006, 0, 0.002, 0.004, 0.005, 0.005, 0.005], belly: 0.56 },
      tail: { kind: 'fluke', len: 0.065, span: 0.24, col: '#4b6072' },
      fins: [
        { t: 'pectoral', at: 0.29, root: 0.036, h: 0.125, sweep: 0.75, elev: -28, ang: -34, shape: 'falcate', flap: 1 },
        { t: 'dorsal', at: 0.76, root: 0.03, h: 0.013, sweep: 0.9 },
      ],
      eye: { at: 0.17, r: 0.0034, ang: -14, col: '#1a1c20' },
      color: { dorsal: '#4d6374', flank: '#5f7687', belly: '#8398a4', line: [-0.55, 0.1, 0.25], fin: '#4b6072', stripes: { h: [-0.6, -0.72, -0.84, -0.94], w: 0.014, until: 0.52, col: '#6d828f' }, spots: { cell: 0.016, r: 0.44, h: [-1.1, 1.1], s: [0, 1], mottle: true, col: '#7d94a2', jitter: 0.15 } },   // (mottled all over, no two alike)
    },
    speed: [2.4, 4],
    beh: { bow: false, agility: 0.35, turn: 0.15, near: [60, 90], arc: { T: 13, base: -4.6, every: [8, 24] } },   // (a great whale: slow to turn, no bow rider)
  },
  {
    id: 'graywhale', name: 'Gray whale', latin: 'Eschrichtius robustus',
    zones: ['kelp'], depth: [3, 12], time: 'day', rarity: 'common',
    size: [11, 14], weightK: 13, price: null, catch: NO,
    school: { size: [2, 2] }, behaviour: 'pod', protected: 'Gray whales are protected. Keep your distance.',
    facts: [
      'Gray whales are mottled with pale scars and crusted with barnacles and whale lice.',
      'They roll onto one side to scoop up mud and filter out the small animals living in it.',
    ],
    body: {
      plan: 'whale',   // a small head, narrow from above and bent down, short broad paddles, no back fin but a hump and a row of knuckles down to the flukes
      shape: { at: [0, 0.025, 0.06, 0.11, 0.17, 0.25, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1], depth: [0.034, 0.06, 0.082, 0.11, 0.14, 0.172, 0.192, 0.188, 0.163, 0.122, 0.077, 0.05, 0.038],
        width: [0.03, 0.052, 0.07, 0.092, 0.122, 0.16, 0.188, 0.184, 0.152, 0.104, 0.058, 0.034, 0.026], centre: [-0.03, -0.024, -0.016, -0.008, -0.003, 0, 0, 0, 0.003, 0.006, 0.008, 0.008, 0.008], belly: 0.53 },
      tail: { kind: 'fluke', len: 0.085, span: 0.25, col: '#5b6166' },
      fins: [
        { t: 'pectoral', at: 0.27, root: 0.066, h: 0.15, sweep: 0.62, elev: -34, ang: -38, shape: 'round', flap: 1 },
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ t: 'dorsal', at: 0.655 + 0.042 * i, root: 0.04 - 0.003 * i, h: (i ? 0.0085 : 0.015) - 0.0006 * i, sweep: 1.2, shape: 'round' })),
      ],
      eye: { at: 0.155, r: 0.0036, ang: -20, col: '#1a1c20' },
      colors: { dorsal: '#565d63', flank: '#697076', belly: '#7e8485', fin: '#5b6166' },
      pattern: [{ type: 'mottle', size: 0.032, fill: 0.42, jitter: 0.9, colour: '#a9aca6' }],
    },
    speed: [1.3, 2.6],
    beh: { bow: false, agility: 0.35, turn: 0.15, near: [60, 90], arc: { T: 9, base: -3.2, every: [8, 22] } },   // (a great whale: slow to turn, no bow rider)
  },
  {
    id: 'manatee', name: 'West Indian manatee', latin: 'Trichechus manatus',
    zones: ['flats', 'reef'], depth: [0.8, 5], time: 'any', rarity: 'common',
    size: [2.5, 3.5], weightK: 22, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Manatees are protected and slow. Never touch or chase one.',
    facts: [
      'Manatees are gentle plant-eaters that graze for hours on seagrass in warm shallow water.',
      'A round paddle tail drives them along, and they come up to breathe every few minutes.',
    ],
    body: {
      plan: 'whale', deep: 1.05, wide: 1.15, tail: { kind: 'rounded', len: 0.16, span: 0.14, col: '#605c55' }, eye: 'tiny',
      parts: { pectoral: { h: 0.15 } },
      colors: { dorsal: '#6e6a62', flank: '#85807a', belly: '#9c978e', fin: '#605c55' },
    },
    speed: [0.3, 1.2],
  },
  {
    id: 'dugong', name: 'Dugong', latin: 'Dugong dugon',
    zones: ['flats', 'reef'], depth: [1, 10], time: 'any', rarity: 'uncommon',
    size: [2.2, 3.0], weightK: 22, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Dugongs are protected and rare. Let it graze in peace.',
    facts: [
      'The dugong is a sea cow of the Indian and Pacific oceans, and the likely source of mermaid stories.',
      'It ploughs seagrass beds with its down-turned snout, leaving long furrows in the sand.',
    ],
    body: {
      plan: 'whale', deep: 0.95, wide: 1.0, tail: { kind: 'fluke', len: 0.12, span: 0.3, col: '#756f64' }, eye: 'tiny',
      parts: { pectoral: { h: 0.14 } },
      colors: { dorsal: '#8a8478', flank: '#a29c8e', belly: '#c4bcac', fin: '#756f64' },
    },
    speed: [0.3, 1.4],
  },
  {
    id: 'seaotter', name: 'Sea otter', latin: 'Enhydra lutris',
    zones: ['kelp'], depth: [0.5, 8], time: 'day', rarity: 'uncommon',
    size: [1.0, 1.4], weightK: 20, price: null, catch: NO,
    school: null, behaviour: 'pod', protected: 'Sea otters are protected. Watch them from the boat.',
    facts: [
      'Sea otters have the thickest fur of any animal, with up to a million hairs per square inch.',
      'They use stones as tools to crack open shellfish and wrap themselves in kelp to stay put while asleep.',
    ],
    body: {
      plan: 'seal', deep: 0.8, wide: 0.8, tail: { kind: 'rounded', len: 0.2, span: 0.1 },
      colors: { dorsal: '#4a3a2c', flank: '#5c4938', belly: '#6e5a46', fin: '#33281e' },
      pattern: [{ type: 'skin', head: 0.22, colour: '#d8c6a8' }],
    },
  },
  {
    id: 'monkseal', name: 'Hawaiian monk seal', latin: 'Neomonachus schauinslandi',
    zones: ['reef', 'flats'], depth: [1, 15], time: 'any', rarity: 'uncommon',
    size: [1.8, 2.4], weightK: 18, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Monk seals are endangered and protected. Keep well back.',
    facts: [
      'Hawaiian monk seals are among the rarest seals, and they live mostly alone around warm reefs.',
      'They sleep on sandy beaches, and hunt eels, octopus and lobster in the reef crevices.',
    ],
    body: {
      plan: 'seal', deep: 0.95, tail: { kind: 'forked', len: 0.13, span: 0.22, col: '#5a5e60' },
      colors: { dorsal: '#6e7274', flank: '#9a9c98', belly: '#e0dcc8', fin: '#555a5c' },
    },
    speed: [0.8, 2.4],
  },
  {
    id: 'elephantseal', name: 'Northern elephant seal', latin: 'Mirounga angustirostris',
    zones: ['kelp'], depth: [3, 40], time: 'any', rarity: 'common',
    size: [3.0, 4.2], weightK: 22, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Elephant seals are protected. They are huge and best left alone.',
    facts: [
      'Adult males grow a great drooping nose and can weigh more than a car.',
      'They spend most of the year at sea, diving for half an hour or more, and rarely stop to rest at the surface.',
    ],
    body: {
      plan: 'seal', deep: 1.15, wide: 1.1, tail: { kind: 'forked', len: 0.13, span: 0.24, col: '#6a6358' },
      colors: { dorsal: '#6e6558', flank: '#8a8070', belly: '#b8ac94', fin: '#5a5348' },
    },
    speed: [0.8, 2.6],
  },
  // ---- sea turtles and sea snakes ----
  {
    id: 'hawksbill', name: 'Hawksbill turtle', latin: 'Eretmochelys imbricata',
    zones: ['reef'], depth: [2, 25], time: 'day', rarity: 'common',
    size: [0.7, 1.0], weightK: 110, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Hawksbills are critically endangered. Let it feed in peace.',
    facts: [
      'The hawksbill has a narrow, pointed beak that reaches into crevices for sponges.',
      'Its shell scutes overlap like roof tiles and glow amber, and it is the most reef-bound of the sea turtles.',
    ],
    body: {
      plan: 'turtle', colors: { dorsal: '#6e4a22', flank: '#a07434', belly: '#f0dc9c', fin: '#5a4a2a' },
      pattern: [{ type: 'scutes', size: 0.12, line: 0.02, colour: '#2a1a0a' }],
    },
  },
  {
    id: 'loggerhead', name: 'Loggerhead turtle', latin: 'Caretta caretta',
    zones: ['open', 'reef', 'flats'], depth: [2, 30], time: 'any', rarity: 'common',
    size: [0.9, 1.2], weightK: 110, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Loggerheads are protected. Keep clear of nesting beaches too.',
    facts: [
      'The loggerhead has a very large head and strong jaws that crack open crabs and conchs.',
      'It crosses whole oceans before it returns to lay eggs on the beach where it hatched.',
    ],
    body: {
      plan: 'turtle', deep: 1.05, colors: { dorsal: '#8a4e22', flank: '#a8662e', belly: '#e8d498', fin: '#7a5a34' },
      pattern: [{ type: 'skin', head: 0.24, tail: 0.86, colour: '#b88a4a' }],
    },
  },
  {
    id: 'leatherback', name: 'Leatherback turtle', latin: 'Dermochelys coriacea',
    zones: ['open', 'deep'], depth: [4, 40], time: 'any', rarity: 'rare',
    size: [1.4, 2.0], weightK: 70, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Leatherbacks are the largest sea turtles and strictly protected. Watch from afar.',
    facts: [
      'The leatherback has no hard shell, only thick oily skin with seven long ridges down its back.',
      'It dives deeper than any other turtle, over a kilometre, to feed on jellyfish.',
    ],
    body: {
      plan: 'turtle', deep: 1.0, colors: { dorsal: '#22282c', flank: '#2c3338', belly: '#9aa0a4', fin: '#262c30' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.35, jitter: 0.9, colour: '#e4e6e6' }],
    },
    speed: [0.8, 1.8],
  },
  {
    id: 'oliveridley', name: 'Olive ridley turtle', latin: 'Lepidochelys olivacea',
    zones: ['open', 'reef'], depth: [2, 30], time: 'any', rarity: 'common',
    size: [0.6, 0.8], weightK: 100, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Olive ridleys are protected. Let it swim on.',
    facts: [
      'The olive ridley is the smallest and most numerous sea turtle, named for its olive green shell.',
      'Thousands of females come ashore together on the same beach to nest in an event called an arribada.',
    ],
    body: {
      plan: 'turtle', deep: 0.95, colors: { dorsal: '#6a6e48', flank: '#7e8258', belly: '#d8d8b0', fin: '#5c6040' },
    },
  },
  {
    id: 'seakrait', name: 'Banded sea krait', latin: 'Laticauda colubrina',
    zones: ['reef'], depth: [1, 20], time: 'day', rarity: 'common',
    size: [0.8, 1.4], weightK: 1.5, price: null, catch: NO,
    school: null, behaviour: 'reef', protected: 'Sea kraits are venomous and protected. Watch it from a safe distance.',
    facts: [
      'The banded sea krait hunts eels in reef holes, then comes ashore to digest and rest.',
      'It is very venomous but gentle, and rarely bites people.',
    ],
    body: {
      plan: 'eel', wide: 0.8, deep: 0.8, dorsal: 'none', pectoral: 'none', tail: { kind: 'rounded', len: 0.05, span: 0.05, col: '#2a3038' }, eye: 'small',
      colors: { dorsal: '#6e8ca2', flank: '#7e9cb2', belly: '#d4dce0', fin: '#2a3038' },
      pattern: [
        { type: 'bars', n: 20, from: 0.12, to: 0.98, width: 0.5, bottom: -0.7, top: 1, colour: '#14181c' },
        { type: 'mask', width: 0.08, height: 1, colour: '#e8d070' },
      ],
    },
    speed: [0.4, 1.0],
  },
  {
    id: 'seasnake', name: 'Yellow-bellied sea snake', latin: 'Hydrophis platurus',
    zones: ['open'], depth: [0.5, 10], time: 'any', rarity: 'common',
    size: [0.6, 1.0], weightK: 1.5, price: null, catch: NO,
    school: null, behaviour: 'cruise', protected: 'Sea snakes are venomous and protected. Do not touch.',
    facts: [
      'This sea snake lives its whole life in open water, drifting in long slicks along ocean currents.',
      'A black back, a yellow belly and a paddle tail dotted with spots warn of its venom.',
    ],
    body: {
      plan: 'eel', wide: 0.8, deep: 0.8, dorsal: 'none', pectoral: 'none', tail: { kind: 'rounded', len: 0.06, span: 0.07, col: '#e8cc50' }, eye: 'small',
      colors: { dorsal: '#16181c', flank: '#2a2a1c', belly: '#f0d040', fin: '#e8cc50' },
      line: [-0.55, -0.1, 0.05],
      pattern: [{ type: 'spots', size: 0.02, fill: 0.3, from: 0.82, to: 1, jitter: 0.8, colour: '#1a1a1a' }],
    },
    speed: [0.3, 0.9],
  },
  // ---- oddities and night life ----
  {
    id: 'flashlightfish', name: 'Flashlight fish', latin: 'Anomalops katoptron',
    zones: ['reef', 'wreck'], depth: [2, 30], time: 'night', rarity: 'uncommon',
    size: [0.1, 0.14], weightK: 20, price: { base: 2, perKg: 12 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [6, 9] }, behaviour: 'school',
    facts: [
      'A pouch under each eye holds glowing bacteria, and the fish blinks it on and off by rolling the pouch.',
      'Flashlight fish hide in caves by day and rise to the reef on dark nights to feed.',
    ],
    body: {
      plan: 'fusiform', deep: 1.1, dorsal: 'single', tail: 'forked', pectoral: 'small', eye: 'big', eyeColour: '#9ff4ff',
      colors: { dorsal: '#14121c', flank: '#1e1c28', belly: '#2c2a38', fin: '#14121c' },
      pattern: [{ type: 'patch', at: 0.12, around: 0.5, size: [0.07, 0.05], colour: '#9ff4f0' }],
    },
    detail: 0, show: 1.8,
  },
  {
    id: 'pineconefish', name: 'Japanese pineconefish', latin: 'Monocentris japonica',
    zones: ['reef', 'wreck'], depth: [10, 40], time: 'dusk', rarity: 'common',
    size: [0.1, 0.17], weightK: 45, price: null, catch: NO,
    school: null, behaviour: 'reef', protected: 'Pineconefish are small and shy. Leave them in their holes.',
    facts: [
      'The pineconefish wears stiff, hard scales like a pinecone, each one edged in black.',
      'Glowing patches on its lower jaw hold light-making bacteria, which it uses at night.',
    ],
    body: {
      plan: 'box', deep: 1.0, dorsal: 'spiny', tail: 'rounded', pectoral: 'small', eye: 'normal',
      colors: { dorsal: '#e8c820', flank: '#f0d838', belly: '#f4e888', fin: '#d8b820' },
      pattern: [{ type: 'scutes', size: 0.07, line: 0.02, colour: '#3a3010' }],
    },
    show: 1.8,
  },
  {
    id: 'midshipman', name: 'Plainfin midshipman', latin: 'Porichthys notatus',
    zones: ['kelp'], depth: [1, 25], time: 'night', rarity: 'common',
    size: [0.2, 0.35], weightK: 12, price: { base: 1, perKg: 5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    facts: [
      'Rows of light organs along its belly give the midshipman its name, like buttons on a naval uniform.',
      'In summer males hum all night under rocks to call females to their nests.',
    ],
    body: {
      plan: 'fusiform', wide: 1.3, deep: 0.8, dorsal: 'long', anal: 'long', tail: 'rounded', pectoral: 'round', pelvic: 'small', eye: 'big',
      colors: { dorsal: '#4a3a4e', flank: '#6a5a6a', belly: '#c8b8a0', fin: '#4a3a4e' },
      pattern: [{ type: 'spots', size: 0.02, fill: 0.5, bottom: -0.8, top: -0.3, from: 0.15, to: 0.9, colour: '#f0d880' }],
    },
  },
  {
    id: 'soldierfish', name: 'Blotcheye soldierfish', latin: 'Myripristis berndti',
    zones: ['reef', 'wreck'], depth: [3, 40], time: 'dusk', rarity: 'common',
    size: [0.2, 0.3], weightK: 16, price: { base: 3, perKg: 14 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: { size: [4, 7] }, behaviour: 'school',
    facts: [
      'Soldierfish are bright red with huge eyes, and they shelter in reef caves all day.',
      'At dusk they drift out in loose groups and grunt at each other while they feed on plankton.',
    ],
    body: {
      plan: 'deep', deep: 0.95, dorsal: 'spiny', anal: 'round', tail: 'forked', pectoral: 'small', eye: 'huge', eyeColour: '#2a0a0a',
      colors: { dorsal: '#c81e22', flank: '#e0383a', belly: '#f2a0a0', fin: '#a81418' },
      pattern: [{ type: 'bands', at: [0.2], width: 0.07, colour: '#8a1014' }],
    },
  },
  {
    id: 'searobin', name: 'Northern sea robin', latin: 'Prionotus carolinus',
    zones: ['kelp'], depth: [2, 30], time: 'any', rarity: 'common',
    size: [0.25, 0.4], weightK: 13, price: { base: 2, perKg: 6 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    facts: [
      'A sea robin walks over the sand on three finger-like rays on each pectoral fin and tastes the bottom with them.',
      'It grunts when caught, and spreads blue-edged wing-like fins to scare off enemies.',
    ],
    body: {
      plan: 'fusiform', deep: 0.85, wide: 1.1, dorsal: 'spiny', pectoral: 'wing', pelvic: 'small', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#8a5a44', flank: '#b08462', belly: '#e8d8c0', fin: '#8a5a44' },
      finColours: { pectoral: '#4a8aa8' },
      pattern: [{ type: 'bars', n: 4, from: 0.3, to: 0.8, width: 0.3, top: 1, bottom: 0, colour: '#5a3a2c' }],
    },
  },
  {
    id: 'flyinggurnard', name: 'Oriental flying gurnard', latin: 'Dactyloptena orientalis',
    zones: ['flats', 'reef'], depth: [3, 40], time: 'day', rarity: 'common',
    size: [0.2, 0.35], weightK: 12, price: { base: 3, perKg: 8 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'reef',
    facts: [
      'It cannot fly, but spreads huge blue-spotted pectoral fins like wings when startled.',
      'Most of the time it walks on the sand on its pelvic fins, looking for crabs and shrimps.',
    ],
    body: {
      plan: 'box', deep: 0.7, wide: 1.0, dorsal: 'spiny', pectoral: 'wing', pelvic: 'small', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#a89070', flank: '#c8b090', belly: '#eadcc4', fin: '#8a7a5a' },
      finColours: { pectoral: '#3a78c8' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.3, jitter: 0.8, colour: '#7a6a4a' }],
    },
  },
  {
    id: 'stargazer', name: 'Northern stargazer', latin: 'Astroscopus guttatus',
    zones: ['kelp'], depth: [1, 25], time: 'any', rarity: 'common',
    size: [0.3, 0.5], weightK: 16, price: { base: 1, perKg: 5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'burrow',
    facts: [
      'A stargazer buries itself in sand with only its eyes, on top of its head, looking up at the sky.',
      'It leaps up to grab passing fish, and it can give a small electric shock.',
    ],
    body: {
      plan: 'fusiform', deep: 0.8, wide: 1.4, dorsal: 'single', anal: 'small', pectoral: 'round', tail: 'rounded', eye: 'big',
      colors: { dorsal: '#6a5c48', flank: '#86786a', belly: '#c8c0b0', fin: '#5e5242' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.5, jitter: 0.8, top: 1, bottom: 0, colour: '#e0d8c8' }],
    },
  },
  {
    id: 'lizardfish', name: 'Inshore lizardfish', latin: 'Synodus foetens',
    zones: ['reef', 'flats'], depth: [1, 30], time: 'day', rarity: 'common',
    size: [0.2, 0.35], weightK: 8, price: { base: 1, perKg: 4 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    facts: [
      'Lizardfish rest on the sand propped on their pelvic fins, waiting to ambush small fish.',
      'The wide mouth is full of needle teeth, and even the tongue has teeth.',
    ],
    body: {
      plan: 'elongate', deep: 0.8, wide: 0.9, dorsal: 'single', pelvic: 'long', tail: 'forked', eye: 'normal',
      colors: { dorsal: '#8a7a58', flank: '#b0a078', belly: '#ece4cc', fin: '#8a7a58' },
      pattern: [{ type: 'saddle', n: 7, from: 0.2, to: 0.9, width: 0.45, colour: '#5a4a30' }],
    },
  },
  {
    id: 'gardeneel', name: 'Spotted garden eel', latin: 'Heteroconger hassi',
    zones: ['flats', 'reef'], depth: [8, 40], time: 'day', rarity: 'common',
    size: [0.4, 0.6], weightK: 1.2, price: null, catch: NO,
    school: { size: [6, 10] }, behaviour: 'burrow',
    facts: [
      'Garden eels live in burrows in the sand and sway above them like a field of grass, feeding on plankton.',
      'If you come closer than a few metres they slip into their holes and vanish.',
    ],
    body: {
      plan: 'eel', wide: 0.55, deep: 0.55, dorsal: 'ribbon', pectoral: 'small', tail: 'none', eye: 'big',
      colors: { dorsal: '#d8d4c8', flank: '#e8e4d8', belly: '#f4f0e8', fin: '#d0ccc0' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.5, jitter: 0.4, from: 0.1, colour: '#1c1c20' }, { type: 'mask', width: 0.08, height: 0.6, colour: '#1c1c20' }],
    },
    detail: 0, show: 1.4,
  },
  {
    id: 'seamoth', name: 'Slender sea moth', latin: 'Eurypegasus draconis',
    zones: ['flats', 'reef'], depth: [2, 30], time: 'any', rarity: 'uncommon',
    size: [0.06, 0.1], weightK: 25, price: null, catch: NO,
    school: null, behaviour: 'hover', protected: 'Sea moths are tiny and fragile. Leave them on the sand.',
    facts: [
      'A sea moth has a hard, jointed shell and wing-like fins, and it walks over the sand on its pelvic fins.',
      'Its tail is made of bony rings that can curl, and it lives on the sandy seabed.',
    ],
    body: {
      plan: 'box', deep: 0.45, wide: 1.8, dorsal: 'none', pectoral: 'wing', pelvic: 'small', tail: 'none', eye: 'normal',
      colors: { dorsal: '#a89070', flank: '#b8a080', belly: '#ddd0b4', fin: '#c8b490' },
      pattern: [{ type: 'bars', n: 6, from: 0.1, to: 0.9, width: 0.3, colour: '#6a5a3a' }],
    },
    show: 2.4,
  },
  {
    id: 'shrimpfish', name: 'Razorfish', latin: 'Aeoliscus strigatus',
    zones: ['reef', 'flats'], depth: [1, 20], time: 'day', rarity: 'uncommon',
    size: [0.1, 0.15], weightK: 9, price: { base: 1, perKg: 8 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [5, 8] }, behaviour: 'school',
    facts: [
      'The razorfish, or shrimpfish, swims head down in tight groups, hiding among sea urchin spines and coral branches.',
      'Its body is thin like a blade, wrapped in thin bony plates, with the tail pointing back like a spine.',
    ],
    body: {
      plan: 'elongate', deep: 1.0, wide: 0.35, dorsal: 'rear', anal: 'none', tail: 'none', pectoral: 'small', eye: 'normal',
      colors: { dorsal: '#c8b898', flank: '#d8cab0', belly: '#f0e8d4', fin: '#c8b898' },
      pattern: [{ type: 'stripes', at: [0, 0.05], width: 0.12, colour: '#3c2c1c', from: 0.1, to: 0.95 }],
    },
    detail: 0, show: 1.8,
  },
  {
    id: 'ghostpipefish', name: 'Harlequin ghost pipefish', latin: 'Solenostomus paradoxus',
    zones: ['reef'], depth: [3, 25], time: 'day', rarity: 'rare',
    size: [0.08, 0.12], weightK: 5, price: null, catch: NO,
    school: null, behaviour: 'hover', protected: 'Ghost pipefish are tiny and rare. Admire it without touching.',
    facts: [
      'The harlequin ghost pipefish looks like a drifting bit of weed or a feather star, which hides it from enemies.',
      'Unlike true pipefish, the female carries the eggs in a pouch made from her own pelvic fins.',
    ],
    body: {
      plan: 'seahorse', curve: [[0, 0], [0.4, 40], [1, 70]], dorsal: 'fan', tail: 'rounded', pectoral: 'small',
      colors: { dorsal: '#d8a030', flank: '#e8b848', belly: '#f4d890', fin: '#c85a28' },
      pattern: [{ type: 'spots', size: 0.05, fill: 0.5, jitter: 0.9, colour: '#3a2a1a' }, { type: 'gradient', from: 0.6, to: 1, colour: '#d85a28' }],
    },
    show: 2.4,
  },
];

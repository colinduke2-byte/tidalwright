// The cold north (Phase 13 task 1.4): species of the fjord, the skerries and the kelp sound, kept in the data but out of the home
// sea. species/index.js leaves this group out of its default list and exports it as NORTH, so nothing spawns, fishes, sells or lists
// them at home or in the far coral chain; the north package (regions/north/life.js) lists them with the cold species the home
// catalogue already holds (cod, pollack, herring, Atlantic mackerel, golden redfish, lingcod, killer whale, humpback, harbour seal).
// The red king crab is in critters-species.js (it walks the floor). Format: species/README.md. Check with: node species/validate.mjs north.js
export default [
  {
    id: 'haddock', name: 'Haddock', latin: 'Melanogrammus aeglefinus',
    zones: ['kelp', 'deep'], depth: [10, 200], time: 'any', rarity: 'common',
    size: [0.4, 0.7], weightK: 9, price: { base: 6, perKg: 9 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, spoon: 0.4, popper: 0, jig: 0.9, plug: 0.2 } },
    school: { size: [4, 8] }, behaviour: 'school',
    facts: [
      'A haddock has a black lateral line and a dark thumbprint above each pectoral fin, which a cod does not.',
      'Haddock feed on the seabed in cold, deep water, on worms, shellfish and sea urchins.',
    ],
    body: {
      plan: 'fusiform', deep: 1.05, dorsal: 'split', anal: 'long', pectoral: 'round', tail: 'emarginate',
      colors: { dorsal: '#585a68', flank: '#8c8e98', belly: '#eceae4', fin: '#5e606e' },
      pattern: [
        { type: 'stripes', at: [0.08], width: 0.03, colour: '#16161c', to: 0.95 },
        { type: 'patch', at: 0.3, around: 0.1, size: [0.035, 0.05], colour: '#0c0c10' },
      ],
    },
  },
  {
    id: 'saithe', name: 'Saithe', latin: 'Pollachius virens',
    zones: ['kelp', 'open'], depth: [5, 200], time: 'any', rarity: 'common',
    size: [0.5, 1.0], weightK: 9, price: { base: 4, perKg: 7 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.7, spoon: 1, popper: 0.1, jig: 1.2, plug: 0.8 } },
    school: { size: [6, 12] }, behaviour: 'school',
    facts: [
      'Saithe, also called coley or coalfish, have a nearly black back, a pale straight line along the side and a small chin barbel at most.',
      'Big schools hunt young herring and krill near the surface, often under diving seabirds.',
    ],
    body: {
      plan: 'fusiform', dorsal: 'split', anal: 'long', pectoral: 'round', tail: 'forked', eye: 'normal',
      colors: { dorsal: '#222e2a', flank: '#56685e', belly: '#d4d8d0', fin: '#2e3a34' },
      pattern: [{ type: 'stripes', at: [0.02], width: 0.025, colour: '#c8d0c4', to: 0.92 }],
    },
  },
  {
    id: 'lumpfish', name: 'Lumpfish', latin: 'Cyclopterus lumpus',
    zones: ['kelp'], depth: [2, 60], time: 'any', rarity: 'common',
    size: [0.28, 0.5], weightK: 36, price: { base: 3, perKg: 5 },
    catch: { spear: true, rod: true, hand: false, trap: true, lures: { bait: 1, spoon: 0.2, popper: 0, jig: 0.3, plug: 0 } },
    school: null, behaviour: 'reef',
    facts: [
      'A lumpfish is a round, clumsy swimmer with rows of bony bumps, and a sucker disc under the chest lets it cling to kelp and rock.',
      'In spring the male turns orange-red and guards the eggs, fanning them with his fins until they hatch.',
    ],
    body: {
      plan: 'puffer', deep: 1.0, wide: 0.85, dorsal: 'rear', anal: 'small', pectoral: 'round', tail: 'rounded', eye: 'small',
      colors: { dorsal: '#445458', flank: '#72847e', belly: '#cc8a5c', fin: '#56666a' },
      pattern: [{ type: 'spots', size: 0.06, fill: 0.55, from: 0.15, to: 0.9, bottom: -0.1, colour: '#9aaaa2', jitter: 0.5 }],
    },
    beh: { above: 0.15 },
  },
  {
    id: 'wolffish', name: 'Atlantic wolffish', latin: 'Anarhichas lupus',
    zones: ['kelp', 'deep'], depth: [5, 150], time: 'any', rarity: 'uncommon',
    size: [0.6, 1.2], weightK: 7, price: { base: 14, perKg: 12 },
    catch: { spear: true, rod: true, hand: false, trap: true, lures: { bait: 1, spoon: 0.2, popper: 0, jig: 0.8, plug: 0.2 } },
    school: null, behaviour: 'reef',
    facts: [
      'The wolffish has big canine teeth in front and flat crushing teeth behind, for breaking crabs, whelks and sea urchins.',
      'It lives alone in a rocky den and a long dorsal fin runs from its head to its tail.',
    ],
    body: {
      plan: 'fusiform', deep: 1.0, wide: 0.95, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded', eye: 'small',
      colors: { dorsal: '#4a4e52', flank: '#6e7478', belly: '#aeb0aa', fin: '#555a5e' },
      pattern: [{ type: 'bars', n: 9, from: 0.2, to: 0.95, width: 0.35, bottom: -0.2, colour: '#2c3034' }],
    },
  },
  {
    id: 'arcticchar', name: 'Arctic char', latin: 'Salvelinus alpinus',
    zones: ['kelp'], depth: [1, 40], time: 'any', rarity: 'uncommon',
    size: [0.3, 0.6], weightK: 11, price: { base: 12, perKg: 16 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.8, spoon: 1.2, popper: 0.2, jig: 0.5, plug: 0.7 } },
    school: { size: [2, 4] }, behaviour: 'school',
    facts: [
      'Arctic char live further north than any other freshwater fish, and some run to sea each summer and come back to the rivers to spawn.',
      'Spawning fish turn bright red below, with pale spots along the sides and white edges on the lower fins.',
    ],
    body: {
      plan: 'fusiform', dorsal: 'single', anal: 'small', pectoral: 'round', tail: 'forked', eye: 'normal',
      colors: { dorsal: '#34483c', flank: '#6a806a', belly: '#e0642e', fin: '#c8602c' },
      finColours: { pectoral: '#e8b090', dorsal: '#34483c' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.4, from: 0.2, to: 0.92, bottom: -0.2, colour: '#f2e8cc', jitter: 0.8 }],
    },
  },
  {
    id: 'halibut', name: 'Atlantic halibut', latin: 'Hippoglossus hippoglossus',
    zones: ['deep', 'kelp'], depth: [20, 300], time: 'any', rarity: 'rare',
    size: [0.8, 2.0], weightK: 9, price: { base: 34, perKg: 10 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, spoon: 0.1, popper: 0, jig: 0.9, plug: 0 } },
    school: null, behaviour: 'burrow',
    facts: [
      'The Atlantic halibut is the largest flatfish: a big one is as long as a rowing boat\'s oar and weighs over a hundred kilograms.',
      'It lies on sand and gravel with both eyes on its dark right side, and rushes up to take cod and haddock.',
    ],
    body: {
      plan: 'flatfish', deep: 1.15, colors: { dorsal: '#4a5038', flank: '#5c6246', belly: '#f4f2ea', fin: '#50563c' }, eyeColour: '#d8c878',
      pattern: [{ type: 'spots', size: 0.06, fill: 0.2, bottom: 0.1, jitter: 0.8, colour: '#6e7456' }],
    },
  },
  {
    id: 'greenlandhalibut', name: 'Greenland halibut', latin: 'Reinhardtius hippoglossoides',
    zones: ['deep'], depth: [50, 300], time: 'any', rarity: 'uncommon',
    size: [0.5, 1.0], weightK: 8, price: { base: 22, perKg: 12 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, spoon: 0, popper: 0, jig: 0.8, plug: 0 } },
    school: null, behaviour: 'cruise',
    facts: [
      'Unlike other flatfish the Greenland halibut swims upright for part of the time, with one eye near the top of its head.',
      'It is dark on both sides, and lives in cold water from the dark floor of the fjord to far below the shelf.',
    ],
    body: {
      plan: 'flatfish', deep: 0.95, colors: { dorsal: '#3e3e46', flank: '#52525a', belly: '#74747c', fin: '#44444c' }, eyeColour: '#e0d8a0',
      pattern: [{ type: 'gradient', from: 0.6, to: 1, colour: '#2c2c32', strength: 0.5 }],
    },
    beh: { floor: 0.9 },
  },
  {
    id: 'greenlandshark', name: 'Greenland shark', latin: 'Somniosus microcephalus',
    zones: ['deep'], depth: [30, 300], time: 'any', rarity: 'rare',
    size: [3.0, 5.0], weightK: 6.5, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'cruise', protected: 'Greenland sharks are protected. Let it glide past; it is in no hurry.',
    facts: [
      'The Greenland shark swims so slowly, about the pace of a person strolling, that it must creep up on sleeping seals.',
      'It may live for four hundred years or more, the longest of any backboned animal known.',
    ],
    body: {
      plan: 'shark',
      shape: { at: [0, 0.05, 0.2, 0.45, 0.75, 1], depth: [0.05, 0.1, 0.16, 0.16, 0.08, 0.045], width: [0.07, 0.13, 0.17, 0.15, 0.07, 0.035], centre: [0, 0, 0, 0, 0, 0.005], belly: 0.5 },
      tail: { kind: 'heterocercal', len: 0.2, span: 0.2, lower: 0.7 },
      fins: [
        { t: 'dorsal', at: 0.5, root: 0.07, h: 0.05, sweep: 0.5, shape: 'round' },
        { t: 'dorsal', at: 0.76, root: 0.05, h: 0.04, sweep: 0.5, shape: 'round' },
        { t: 'pectoral', at: 0.27, root: 0.05, h: 0.08, sweep: 0.8, elev: -20, shape: 'round', flap: 1 },
        { t: 'pelvic', at: 0.62, root: 0.04, h: 0.045, sweep: 0.6, elev: -30 },
      ],
      eye: { at: 0.1, r: 0.008, ang: 20, col: '#c8c8a0' },
      colors: { dorsal: '#5e5c58', flank: '#77746d', belly: '#a8a49a', fin: '#5c5a56' },
      line: [-0.3, 0.1, 0.1],
    },
    speed: [0.25, 0.8],
    beh: { kind: 'cruise', groups: 1, count: 1, pull: 0.3, agility: 0.5, near: [30, 55], minWater: 25 },
  },
  {
    id: 'greyseal', name: 'Grey seal', latin: 'Halichoerus grypus',
    like: 'seal',
    zones: ['kelp'], depth: [1.5, 20], time: 'any', rarity: 'uncommon',
    size: [1.8, 2.8], weightK: 15, price: null,
    protected: 'Grey seals are protected. They are curious; watch them from a distance.',
    facts: [
      'The grey seal has a long, straight nose like a horse\'s, and the bulls grow to over two hundred kilograms.',
      'Pups are born with white fur on rocky shores in autumn and cannot swim until they moult it.',
    ],
    body: {
      shape: { at: [0, 0.025, 0.06, 0.095, 0.125, 0.165, 0.21, 0.27, 0.35, 0.45, 0.56, 0.68, 0.8, 0.9, 0.96, 1], depth: [0.05, 0.072, 0.087, 0.101, 0.114, 0.123, 0.126, 0.146, 0.182, 0.214, 0.222, 0.196, 0.138, 0.084, 0.06, 0.048], width: [0.05, 0.075, 0.086, 0.098, 0.112, 0.124, 0.127, 0.15, 0.188, 0.225, 0.235, 0.205, 0.14, 0.081, 0.054, 0.042], centre: [-0.012, -0.009, -0.004, 0, 0.003, 0.003, 0, -0.003, -0.006, -0.008, -0.008, -0.005, -0.001, 0.002, 0.003, 0.003], belly: 0.5 },
      eye: { at: 0.122, r: 0.0098, ang: 28, col: '#15110e' },
      color: { dorsal: '#58564f', flank: '#8a877c', belly: '#c4c0b2', muzzle: '#8f897b', spots: { cell: 0.07, r: 0.34, h: [-0.3, 1.1], s: [0.1, 0.95], col: '#3c3a34', jitter: 0.6 } },
    },
  },
];

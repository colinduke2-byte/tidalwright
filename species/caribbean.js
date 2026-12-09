// The Phase 8 Caribbean batch: the species the home sea was missing, and the Caribbean stand-ins for the Indo-Pacific
// species that moved out to species/farcoral.js. Written from docs/drafts/phase8-caribbean-species.md and
// phase8-species-journal.md (the blacktip shark replaces the blacktip reef shark in place, in sharks-rays.js, and keeps
// the id `blacktip`). Format: species/README.md. Check with: node species/validate.mjs caribbean.js
//
// Catch rule: almost every fish is taken (rod and spear); the blue parrotfish is a protected photograph-only fish.
// No dolphin or whale is ever caught (their entries are protected in batch6.js and tests/species/caribbean.mjs checks it).
export default [
  {
    id: 'blueparrot', name: 'Blue parrotfish', latin: 'Scarus coeruleus',
    zones: ['reef'], depth: [3, 25], time: 'day', rarity: 'uncommon',
    size: [0.3, 0.85], weightK: 17, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [2, 3] }, behaviour: 'school', protected: 'Blue parrotfish are protected here. Photograph it and leave it to graze.',
    facts: [
      'A blue parrotfish scrapes algae from the reef with a beak of fused teeth, and you can hear the crunch.',
      'Large adults grow a blunt, fleshy forehead and a tail that curves inwards.',
    ],
    body: {
      plan: 'deep', deep: 1.0, wide: 0.9, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#245988', flank: '#397fa7', belly: '#6aa3bd', fin: '#326e92' }, tailColour: '#326e92',
      pattern: [{ type: 'gradient', from: 0, to: 0.16, colour: '#cbd8cd', strength: 0.8 }],
    },
  },
  {
    id: 'rockbeauty', name: 'Rock beauty', latin: 'Holacanthus tricolor',
    zones: ['reef'], depth: [3, 30], time: 'day', rarity: 'uncommon',
    size: [0.1, 0.28], weightK: 18, price: { base: 10, perKg: 40 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    facts: [
      'The rock beauty has a yellow face and tail and a dark saddle over most of the body.',
      'It picks at sponges close to the reef and slips behind the rock when a diver comes near.',
    ],
    body: {
      plan: 'disc', deep: 0.95, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded',
      colors: { dorsal: '#252528', flank: '#e9b82c', belly: '#252528', fin: '#252528' }, tailColour: '#f1c83f',
      pattern: [
        { type: 'patch', at: 0.62, around: 0.0, size: [0.5, 0.95], colour: '#252528' },
      ],
    },
  },
  {
    id: 'graysby', name: 'Graysby', latin: 'Cephalopholis cruentata',
    zones: ['reef'], depth: [3, 35], time: 'day', rarity: 'common',
    size: [0.16, 0.35], weightK: 15, price: { base: 6, perKg: 10 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 20, minWater: 4 },
    facts: [
      'The graysby is a small grouper that waits beside a crevice and darts out at passing prey.',
      'It is spotted red-brown, with a few dark spots along the base of the back fin.',
    ],
    body: {
      plan: 'deep', deep: 0.85, wide: 0.9, dorsal: 'spiny', anal: 'round', pectoral: 'round', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#8c8070', flank: '#9d9078', belly: '#c0ad95', fin: '#8c8070' },
      pattern: [
        { type: 'spots', size: 0.02, fill: 0.5, from: 0.08, to: 0.95, bottom: -0.5, top: 0.9, colour: '#8a4434' },
        { type: 'patch', at: 0.62, around: 0.04, size: [0.2, 0.06], colour: '#2b2520' },
      ],
    },
  },
  {
    id: 'bluestripedgrunt', name: 'Bluestriped grunt', latin: 'Haemulon sciurus',
    zones: ['reef'], depth: [2, 30], time: 'day', rarity: 'common',
    size: [0.18, 0.38], weightK: 14, price: { base: 5, perKg: 9 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 0.6 } },
    school: { size: [8, 14] }, behaviour: 'school',
    facts: [
      'Bluestriped grunts rest in schools under ledges by day and feed over sand and seagrass after dark.',
      'Blue stripes run along a yellow body, and the tail and the soft back fin are dark.',
    ],
    body: {
      plan: 'fusiform', deep: 0.95, dorsal: 'spiny', anal: 'round', pectoral: 'long', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#d8b847', flank: '#e0c554', belly: '#ddd3a9', fin: '#443c32' }, tailColour: '#443c32',
      pattern: [{ type: 'stripes', at: [0.6, 0.3, 0, -0.3], width: 0.09, colour: '#4387b8', to: 0.92 }],
    },
    detail: 0,
  },
  {
    id: 'whitegrunt', name: 'White grunt', latin: 'Haemulon plumierii',
    zones: ['reef', 'flats'], depth: [2, 35], time: 'dusk', rarity: 'common',
    size: [0.18, 0.35], weightK: 14, price: { base: 5, perKg: 9 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: { size: [6, 12] }, behaviour: 'school',
    facts: [
      'A white grunt grinds its throat teeth to make the grunting sound, and the red inside its mouth shows when it opens wide.',
      'Groups lie under ledges by day and spread over sand and grass after dusk.',
    ],
    body: {
      plan: 'fusiform', deep: 1.0, dorsal: 'spiny', anal: 'round', pectoral: 'round', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#a8a69c', flank: '#bdbab0', belly: '#e6e2d6', fin: '#a8a69c' },
      pattern: [
        { type: 'stripes', at: [0.38, 0.12], width: 0.07, colour: '#5e8ba9', to: 0.3 },
        { type: 'mask', width: 0.04, height: 0.2, colour: '#a53632' },
      ],
    },
    detail: 0,
  },
  {
    id: 'lanesnapper', name: 'Lane snapper', latin: 'Lutjanus synagris',
    zones: ['reef', 'flats'], depth: [3, 40], time: 'any', rarity: 'common',
    size: [0.18, 0.35], weightK: 14, price: { base: 6, perKg: 11 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 0.8 } },
    school: { size: [4, 8] }, behaviour: 'school',
    facts: [
      'Lane snappers are pink-silver with narrow yellow lines and a dark spot high on the side.',
      'Loose groups work the sand and seagrass beside reefs, and lift away together from a diver.',
    ],
    body: {
      plan: 'fusiform', deep: 0.95, dorsal: 'spiny', anal: 'falcate', pectoral: 'long', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#b88a88', flank: '#c59a98', belly: '#eadad6', fin: '#af6264' },
      pattern: [
        { type: 'stripes', at: [0.5, 0.25, 0, -0.25], width: 0.06, colour: '#d9b75d', to: 0.95 },
        { type: 'patch', at: 0.58, around: 0.18, size: [0.05, 0.06], colour: '#383134' },
      ],
    },
    detail: 0,
  },
  {
    id: 'greysnapper', name: 'Grey snapper', latin: 'Lutjanus griseus',
    zones: ['reef', 'flats', 'wreck'], depth: [1, 40], time: 'dusk', rarity: 'common',
    size: [0.2, 0.55], weightK: 14, price: { base: 8, perKg: 11 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 0.8, plug: 0.4 } },
    school: { size: [3, 6] }, behaviour: 'school',
    facts: [
      'Young grey snappers live among mangrove roots and pilings, and move out to reefs and wrecks as they grow.',
      'The body is grey to brown with a few red-brown marks, and young fish have a dark stripe through the eye.',
    ],
    body: {
      plan: 'fusiform', deep: 0.95, dorsal: 'spiny', anal: 'round', pectoral: 'long', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#686a5a', flank: '#9b9180', belly: '#cec2ab', fin: '#7d7664' },
      pattern: [
        { type: 'spots', size: 0.014, fill: 0.3, from: 0.2, to: 0.85, bottom: -0.2, top: 0.6, colour: '#985d50' },
        { type: 'mask', width: 0.05, height: 0.16, colour: '#494338' },
      ],
    },
  },
  {
    id: 'schoolmaster', name: 'Schoolmaster', latin: 'Lutjanus apodus',
    zones: ['reef', 'wreck'], depth: [1, 30], time: 'day', rarity: 'common',
    size: [0.18, 0.4], weightK: 15, price: { base: 7, perKg: 11 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 0.8 } },
    school: { size: [3, 6] }, behaviour: 'school',
    facts: [
      'Schoolmasters hang in small groups under reef ledges by day, and the outer fish turns into the shade first.',
      'The fins are yellow against an olive-grey body with narrow pale bars.',
    ],
    body: {
      plan: 'deep', deep: 0.95, dorsal: 'spiny', anal: 'round', pectoral: 'long', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#77745b', flank: '#a4a28d', belly: '#d8d4bd', fin: '#d9aa32' }, tailColour: '#d9aa32',
      pattern: [{ type: 'bars', n: 7, from: 0.2, to: 0.85, width: 0.2, colour: '#cbc5a9', bottom: -0.3 }],
    },
  },
  {
    id: 'hogfish', name: 'Hogfish', latin: 'Lachnolaimus maximus',
    zones: ['reef', 'flats'], depth: [3, 30], time: 'day', rarity: 'uncommon',
    size: [0.2, 0.6], weightK: 18, price: { base: 14, perKg: 14 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'reef',
    facts: [
      'A hogfish pushes its long snout into the sand to root out shellfish and crabs.',
      'The first three spines of the back fin trail as long filaments, and an old male has a dark face.',
    ],
    body: {
      plan: 'deep', deep: 1.0, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'lunate', eye: 'normal', eyeColour: '#a53635',
      colors: { dorsal: '#a56e60', flank: '#d9b5a4', belly: '#f0dcd0', fin: '#cfad55' },
      pattern: [
        { type: 'gradient', from: 0, to: 0.22, colour: '#563e3b', strength: 0.9 },
        { type: 'spots', size: 0.03, fill: 0.3, from: 0.3, to: 0.9, bottom: -0.1, top: 1, colour: '#a56e60' },
      ],
    },
  },
  {
    id: 'redhind', name: 'Red hind', latin: 'Epinephelus guttatus',
    zones: ['reef', 'wreck'], depth: [5, 45], time: 'day', rarity: 'uncommon',
    size: [0.2, 0.45], weightK: 17, price: { base: 10, perKg: 11 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 22, minWater: 4 },
    facts: [
      'The red hind is a sturdy grouper with round red spots over a pale body.',
      'It holds low beside a ledge and lunges at smaller fish. The soft fins have dark rear edges.',
    ],
    body: {
      plan: 'deep', deep: 0.9, wide: 0.95, dorsal: 'spiny', anal: 'round', pectoral: 'round', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#c7ae91', flank: '#d3bea1', belly: '#e1cfb3', fin: '#b79a7c' },
      pattern: [{ type: 'spots', size: 0.026, fill: 0.5, from: 0.05, to: 0.95, bottom: -0.6, top: 1, colour: '#a84438' }],
    },
  },
  {
    id: 'coney', name: 'Coney', latin: 'Cephalopholis fulva',
    zones: ['reef'], depth: [2, 35], time: 'day', rarity: 'common',
    size: [0.15, 0.35], weightK: 14, price: { base: 6, perKg: 10 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 20, minWater: 4 },
    facts: [
      'A coney hovers near cover and sometimes follows a moray to pick up fish the eel flushes out.',
      'Its colour changes between a reddish brown and a pale form, but the dark spots at the tail base stay.',
    ],
    body: {
      plan: 'deep', deep: 0.85, wide: 0.9, dorsal: 'spiny', anal: 'round', pectoral: 'round', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#9f654d', flank: '#b08460', belly: '#c5ab88', fin: '#9f654d' },
      pattern: [
        { type: 'spots', size: 0.012, fill: 0.5, from: 0.1, to: 0.9, bottom: -0.4, top: 0.9, colour: '#77a5ae' },
        { type: 'patch', at: 0.86, around: 0.08, size: [0.07, 0.07], colour: '#292625' },
      ],
    },
  },
  {
    id: 'frenchangel', name: 'French angelfish', latin: 'Pomacanthus paru',
    zones: ['reef'], depth: [2, 35], time: 'day', rarity: 'uncommon',
    size: [0.15, 0.45], weightK: 18, price: { base: 12, perKg: 36 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    facts: [
      'Adult French angelfish are dark with a yellow edge on many scales, and they cruise reef faces in pairs.',
      'Young fish have broad yellow bands across a black body, and sometimes clean other fish.',
    ],
    body: {
      plan: 'disc', deep: 0.95, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded',
      colors: { dorsal: '#33353a', flank: '#3e4046', belly: '#4a4c52', fin: '#33353a' }, tailColour: '#33353a',
      pattern: [
        { type: 'spots', size: 0.03, fill: 0.55, from: 0.15, to: 0.95, bottom: -0.9, top: 0.9, colour: '#cdb449' },
        { type: 'gradient', from: 0, to: 0.16, colour: '#cac4b1', strength: 0.7 },
      ],
    },
  },
  {
    id: 'spanishmackerel', name: 'Spanish mackerel', latin: 'Scomberomorus maculatus',
    zones: ['open', 'reef'], depth: [1, 20], time: 'day', rarity: 'uncommon',
    size: [0.3, 0.75], weightK: 9, price: { base: 6, perKg: 6 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.7, spoon: 1.2, popper: 0.6, jig: 0.6, plug: 1 }, jumps: true },
    school: { size: [3, 6] }, behaviour: 'school',
    facts: [
      'Yellow to bronze spots mark the silver sides, and the front of the first back fin is black.',
      'Schools chase small fish near the surface close to passes, and turn up now and then through the year.',
    ],
    body: {
      plan: 'elongate', wide: 0.9, deep: 1.0, dorsal: 'low', tail: 'lunate', finlets: true, finletColour: '#8aa0aa', pectoral: 'small',
      colors: { dorsal: '#3a5f66', flank: '#c9d3d4', belly: '#f4f6f4', fin: '#7a9096' },
      pattern: [{ type: 'spots', size: 0.03, fill: 0.35, from: 0.3, to: 0.85, bottom: -0.2, top: 0.5, colour: '#cba448' }],
    },
  },
];

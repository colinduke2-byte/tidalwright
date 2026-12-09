// The far coral chain (Indo-Pacific species). They are kept here, in the data, but never spawn in the home sea and are
// not in the encyclopedia or the rod table: species/index.js leaves this group out of its default list and exports it as
// FAR_CORAL. Phase 11 brings them back in the far coral chain region. Old saves that name them are mapped to their
// Caribbean replacements by species/legacy.js. Format: species/README.md. Check with: node species/validate.mjs
export default [
  {
    id: 'blacktipreef', name: 'Blacktip reef shark', latin: 'Carcharhinus melanopterus',
    zones: ['reef', 'flats', 'wreck'], depth: [2.5, 14], time: 'any', rarity: 'common',
    size: [1.184, 2.016], weightK: 6.5, price: { base: 5, perKg: 1 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: null, behaviour: 'patrol',
    facts: [
      'Blacktip reef sharks patrol shallow reefs and lagoons, often in water barely deep enough to cover them.',
      'They are shy of people and usually keep their distance.',
    ],
    body: {
      plan: 'shark',
      shape: { at: [0, 0.07, 0.25, 0.45, 0.75, 1], depth: [0.03, 0.09, 0.16, 0.17, 0.09, 0.045], width: [0.05, 0.13, 0.17, 0.15, 0.07, 0.035], centre: [0.015, 0.01, 0, 0, 0, 0.005], belly: 0.45 },
      tail: { kind: 'heterocercal', len: 0.24, span: 0.32, lower: 0.55 },
      fins: [
        { t: 'dorsal', at: 0.38, root: 0.13, h: 0.12, sweep: 0.7, shape: 'falcate' },
        { t: 'dorsal', at: 0.78, root: 0.04, h: 0.03, sweep: 0.8 },
        { t: 'anal', at: 0.8, root: 0.04, h: 0.03, sweep: 0.8 },
        { t: 'pectoral', at: 0.28, root: 0.07, h: 0.2, sweep: 1.1, elev: -14, shape: 'falcate', flap: 1 },
        { t: 'pelvic', at: 0.6, root: 0.05, h: 0.06, sweep: 0.8, elev: -30 },
      ],
      eye: { at: 0.11, r: 0.016, ang: 18, col: '#c8b88a' },
      color: { dorsal: '#7b7f78', flank: '#9b9c90', belly: '#f4f1ea', line: [-0.35, 0.1, 0.08], fin: '#80837c', tip: ['#121214', 0.7], bars: { s: [0.19, 0.27], n: 4, w: 0.22, h: [-0.35, 0.35], col: '#5c605a' }, stripes: { h: [-0.18], w: 0.07, until: 0.85, col: '#ece6d6' } },
      swim: { mode: 'lateral', freq: 0.8, amp: 0.09, waves: 0.85, head: 0.03, start: 0.18, pow: 1.4, flap: [0.06, 0, 0, 0.5] },
    },
    family: 'shark', show: 1, detail: 1, speed: [1.4, 3],
    beh: { kind: 'patrol', groups: 2, count: 1, pull: 0.6, agility: 1.2, near: [22, 45], minWater: 3 },
  },
  {
    id: 'emperorangel', name: 'Emperor angelfish', latin: 'Pomacanthus imperator',
    zones: ['reef'], depth: [3, 60], time: 'day', rarity: 'uncommon',
    size: [0.25, 0.4], weightK: 18, price: { base: 12, perKg: 40 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    facts: [
      'Young emperor angelfish are dark blue with white rings. The adult looks entirely different, with gold and blue stripes.',
      'Adults hold a home patch on the reef and feed on sponges.',
    ],
    body: {
      plan: 'disc', deep: 0.95, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded',
      colors: { dorsal: '#2c5fb8', flank: '#e9c53a', belly: '#f2dc72', fin: '#d9b02c' }, tailColour: '#f6d84a',
      pattern: [
        { type: 'stripes', at: [0.5, 0.15, -0.2, -0.5], width: 0.08, colour: '#3a78d6', to: 0.85 },
        { type: 'mask', width: 0.12, height: 0.45, colour: '#10204e' },
      ],
    },
  },
  {
    id: 'napoleonwrasse', name: 'Humphead wrasse', latin: 'Cheilinus undulatus',
    zones: ['reef'], depth: [2, 60], time: 'day', rarity: 'rare',
    size: [0.8, 1.8], weightK: 16, price: { base: 40, perKg: 6 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'cruise',
    facts: [
      'The humphead wrasse can grow as long as a person and live for decades, wearing a bump on its forehead.',
      'It is one of the few animals that eats poisonous crown-of-thorns starfish.',
      'Wild numbers have fallen sharply, so seeing one is a treat.',
    ],
    body: {
      plan: 'deep', deep: 0.95, wide: 1.1, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded', eye: 'normal', eyeColour: '#e8a030',
      colors: { dorsal: '#2c8a86', flank: '#3aa49c', belly: '#8fd0be', fin: '#2f9a96' },
      pattern: [
        { type: 'stripes', at: [0.7], width: 0.04, colour: '#1a5f6a', to: 0.5 },
        { type: 'spots', size: 0.025, fill: 0.25, from: 0.7, to: 1, bottom: -0.4, top: 0.9, colour: '#1c6f78' },
      ],
      parts: { dorsal: { h: 0.12 } },
    },
  },
  {
    id: 'bluestripesnapper', name: 'Bluestripe snapper', latin: 'Lutjanus kasmira',
    zones: ['reef', 'wreck'], depth: [3, 60], time: 'day', rarity: 'common',
    size: [0.2, 0.35], weightK: 13, price: { base: 6, perKg: 9 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 0.8 } },
    school: { size: [8, 14] }, behaviour: 'school',
    facts: [
      'Bluestripe snappers rest in large, still schools by day and spread out to hunt at night.',
      'Four blue stripes run along a bright yellow body.',
    ],
    body: {
      plan: 'fusiform', deep: 0.95, dorsal: 'spiny', anal: 'round', pectoral: 'long', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#f2d02a', flank: '#f6dc3a', belly: '#fbf0c0', fin: '#f6d440' },
      pattern: [{ type: 'stripes', at: [0.6, 0.3, 0, -0.3], width: 0.1, colour: '#3a7ae0', to: 0.95 }],
    },
    detail: 0,
  },
  {
    id: 'peacockgrouper', name: 'Peacock hind', latin: 'Cephalopholis argus',
    zones: ['reef'], depth: [1, 40], time: 'day', rarity: 'common',
    size: [0.3, 0.5], weightK: 15, price: { base: 12, perKg: 9 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 20, minWater: 4 },   // lives at the coral heads of the lagoon garden and the patch reefs (corals.spearSpots)
    facts: [
      'The peacock hind is a small grouper dotted with blue spots, found from East Africa to the Pacific.',
      'It waits among the coral and darts out to snatch small fish. It is sometimes seen hunting alongside moray eels.',
    ],
    body: {
      plan: 'deep', deep: 0.85, wide: 0.9, dorsal: 'spiny', anal: 'round', pectoral: 'round', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#3a2a22', flank: '#5a4034', belly: '#8a6a58', fin: '#40302a' },
      pattern: [
        { type: 'spots', size: 0.014, fill: 0.55, from: 0.05, to: 1, bottom: -0.6, top: 1, colour: '#4aa8e8' },
        { type: 'bars', n: 5, from: 0.2, to: 0.85, width: 0.25, colour: '#2a1e18', bottom: 0 },
      ],
    },
  },
  {
    id: 'regalangel', name: 'Regal angelfish', latin: 'Pygoplites diacanthus',
    zones: ['reef'], depth: [1, 80], time: 'day', rarity: 'uncommon',
    size: [0.18, 0.25], weightK: 18, price: { base: 10, perKg: 40 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    facts: [
      'The regal angelfish is striped in orange, white and blue, with a deep blue tail and a black eye mask.',
      'It is shy and never strays far from caves and crevices. It feeds on sponges and tunicates.',
    ],
    body: {
      plan: 'disc', deep: 0.9, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'rounded', eye: 'normal',
      colors: { dorsal: '#f08a20', flank: '#f8a838', belly: '#f6d0a0', fin: '#2a60c8' }, tailColour: '#f6d84a',
      pattern: [
        { type: 'bars', n: 6, from: 0.18, to: 0.8, width: 0.22, colour: '#f2f2ee', top: 1, bottom: -0.7 },
        { type: 'gradient', from: 0.82, to: 0.97, colour: '#f6d84a' },
        { type: 'mask', width: 0.08, height: 0.4, colour: '#14246a' },
      ],
    },
  },
];

// Deep water species. Format: species/README.md. Check with: node species/validate.mjs
export default [
  {
    id: 'swordfish', name: 'Swordfish', latin: 'Xiphias gladius',
    zones: ['deep'], depth: [6, 30], time: 'night', rarity: 'uncommon',
    size: [1.976, 3.224], weightK: 8, price: { base: 30, perKg: 1.1 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.15, spoon: 0.1, popper: 0.05, jig: 0.6, plug: 0.5 } },
    school: null, behaviour: 'cruise',
    facts: [
      'A swordfish slashes through schools of fish with its flat bill.',
      'It warms its eyes and brain so it can hunt in cold, dark water.',
    ],
    body: {
      plan: 'billfish',
      shape: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.035, 0.12, 0.17, 0.15, 0.08, 0.04], width: [0.03, 0.1, 0.14, 0.12, 0.06, 0.035] },
      tail: { kind: 'lunate', len: 0.14, span: 0.42 },
      bill: { len: 0.3, r: 0.016, col: '#2e2b3a' },
      fins: [
        { t: 'dorsal', at: 0.2, root: 0.1, h: 0.15, sweep: 0.75, shape: 'falcate' },
        { t: 'dorsal', at: 0.9, root: 0.03, h: 0.03, sweep: 0.8 },
        { t: 'anal', at: 0.62, root: 0.06, h: 0.06, sweep: 0.8, shape: 'falcate' },
        { t: 'pectoral', at: 0.23, root: 0.04, h: 0.15, sweep: 1.3, elev: -30, shape: 'falcate', flap: 1 },
      ],
      eye: { at: 0.09, r: 0.03, ang: 14, col: '#6a84a8' },
      color: { dorsal: '#332e48', flank: '#7a7690', belly: '#d6d4dc', line: [-0.35, 0.25, 0.1], fin: '#2c2840' },
      swim: { mode: 'lateral', freq: 1.6, amp: 0.08, waves: 0.55, head: 0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] },
    },
    family: 'bony', show: 1, detail: 1, speed: [1.8, 6],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.4, agility: 0.8, near: [30, 60], turn: 0.5, minWater: 14 },
  },
  {
    id: 'marlin', name: 'Blue marlin', latin: 'Makaira nigricans',
    zones: ['deep', 'open'], depth: [3, 22], time: 'any', rarity: 'uncommon',
    size: [2.28, 3.72], weightK: 7, price: { base: 40, perKg: 1 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.08, spoon: 0.15, popper: 0.35, jig: 0.05, plug: 1.5 } },
    school: null, behaviour: 'cruise',
    facts: [
      'Blue marlin are among the fastest fish in the sea and leap high when hooked.',
      'Their stripes light up bright blue when they hunt.',
    ],
    body: {
      plan: 'billfish',
      shape: { at: [0, 0.08, 0.28, 0.55, 0.8, 1], depth: [0.035, 0.12, 0.16, 0.14, 0.07, 0.035], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
      tail: { kind: 'lunate', len: 0.13, span: 0.44 },
      bill: { len: 0.22, r: 0.012, col: '#14284e' },
      fins: [
        { t: 'dorsal', at: 0.12, root: 0.48, h: 0.15, sweep: 0.25, shape: 'falcate', col: '#1a3c8a' },
        { t: 'anal', at: 0.62, root: 0.08, h: 0.07, sweep: 0.8, shape: 'falcate' },
        { t: 'pectoral', at: 0.22, root: 0.04, h: 0.16, sweep: 1.3, elev: -25, shape: 'falcate', flap: 1 },
        { t: 'pelvic', at: 0.3, root: 0.02, h: 0.1, sweep: 0.9 },
      ],
      eye: { at: 0.08, r: 0.024, ang: 12, col: '#c0d0e0' },
      color: { dorsal: '#0f2f6e', flank: '#3c78b8', belly: '#e8eef4', line: [-0.3, 0.25, 0.08], fin: '#18346e', bars: { s: [0.22, 0.82], n: 13, w: 0.22, h: [-0.25, 0.55], col: '#8ad0f4' } },
      swim: { mode: 'lateral', freq: 1.5, amp: 0.08, waves: 0.55, head: 0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] },
    },
    family: 'bony', show: 1, detail: 1, speed: [2, 7],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.4, agility: 0.9, near: [30, 60], turn: 0.6, minWater: 12 },
  },
  // ---- Phase 4 additions ----
  {
    id: 'opah', name: 'Opah', latin: 'Lampris guttatus',
    zones: ['deep'], depth: [8, 30], time: 'any', rarity: 'rare',
    size: [0.9, 1.8], weightK: 28, price: { base: 35, perKg: 2 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['jig', 'bait'] },
    school: null, behaviour: 'cruise',
    facts: [
      'The opah, or moonfish, is a round fish as big as a cartwheel with bright red fins.',
      'It is the only fish known to keep its whole body warm, like a mammal.',
    ],
    body: {
      plan: 'disc', deep: 0.85, dorsal: 'crest', pectoral: 'long', anal: 'falcate', tail: 'lunate',
      colors: { dorsal: '#3a3a7a', flank: '#c86a8a', belly: '#f0c0c8', fin: '#d42c2c' }, tailColour: '#d42c2c', eyeColour: '#f0d060',
      pattern: [{ type: 'spots', size: 0.05, fill: 0.5, colour: '#f6f0e4' }],
    },
  },
];

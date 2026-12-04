// Wreck field species. Format: species/README.md. Check with: node species/validate.mjs
export default [
  {
    id: 'goliath', name: 'Goliath grouper', latin: 'Epinephelus itajara',
    zones: ['wreck'], depth: [8, 30], time: 'any', rarity: 'uncommon',
    size: [1.52, 2.48], weightK: 37, price: { base: 20, perKg: 0.5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.8, spoon: 0.1, popper: 0, jig: 1.2, plug: 0 } },
    school: null, behaviour: 'reef',
    facts: [
      'Goliath groupers can grow bigger than a diver and live for decades.',
      'They make a deep booming sound to warn others away from their wreck.',
    ],
    body: {
      plan: 'deep',
      shape: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.06, 0.24, 0.3, 0.27, 0.16, 0.12], width: [0.05, 0.17, 0.22, 0.19, 0.09, 0.06], centre: [-0.02, 0, 0, 0, 0, 0] },
      tail: { kind: 'rounded', len: 0.16, span: 0.27 },
      fins: [
        { t: 'dorsal', at: 0.3, root: 0.46, h: 0.07, sweep: 0.4, shape: 'round' },
        { t: 'pectoral', at: 0.3, root: 0.06, h: 0.15, sweep: 0.5, elev: -25, shape: 'round', flap: 1 },
        { t: 'pelvic', at: 0.35, root: 0.05, h: 0.09, sweep: 0.6, shape: 'round' },
        { t: 'anal', at: 0.68, root: 0.12, h: 0.09, sweep: 0.4, shape: 'round' },
      ],
      eye: { at: 0.1, r: 0.02, ang: 26, col: '#c8a050' },
      color: { dorsal: '#544c32', flank: '#7e7550', belly: '#c6bd98', line: [-0.45, 0.3, 0.15], fin: '#4a4430', bars: { s: [0.16, 0.86], n: 5, w: 0.35, h: [-0.5, 0.65], col: '#3a3626' }, spots: { cell: 0.03, r: 0.32, h: [-0.2, 1], s: [0, 0.5], col: '#2c281c', jitter: 0.3 } },
      swim: { mode: 'lateral', freq: 0.6, amp: 0.06, waves: 0.8, head: 0.03, start: 0.3, pow: 1.6, flap: [0.35, 0, 0, 0.8] },
    },
    family: 'bony', show: 1, detail: 2, speed: [0.25, 0.9],
    beh: { kind: 'reef', groups: 3, count: 1, radius: 2, pull: 0.4, agility: 0.8, near: [14, 30], above: 1.6, minWater: 6, site: 'wreck' },
  },
  {
    id: 'amberjack', name: 'Greater amberjack', latin: 'Seriola dumerili',
    zones: ['wreck'], depth: [6, 26], time: 'any', rarity: 'common',
    size: [0.888, 1.512], weightK: 14.5, price: { base: 15, perKg: 2 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.6, spoon: 0.9, popper: 0.7, jig: 1.4, plug: 0.6 } },
    school: { size: [8, 8] }, behaviour: 'school',
    facts: [
      'Greater amberjacks circle wrecks in fast, curious groups.',
      'A dark bar runs through the eye, which is how divers tell them from other jacks.',
    ],
    body: {
      plan: 'fusiform',
      shape: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.04, 0.17, 0.23, 0.2, 0.09, 0.05], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
      tail: { kind: 'forked', len: 0.18, span: 0.34 },
      fins: [
        { t: 'dorsal', at: 0.24, root: 0.06, h: 0.05, sweep: 0.6 },
        { t: 'dorsal', at: 0.4, root: 0.38, h: 0.09, sweep: 0.4, shape: 'falcate' },
        { t: 'anal', at: 0.62, root: 0.22, h: 0.07, sweep: 0.4, shape: 'falcate' },
        { t: 'pectoral', at: 0.26, root: 0.03, h: 0.1, sweep: 1, elev: -15, shape: 'falcate', flap: 1 },
        { t: 'pelvic', at: 0.3, root: 0.03, h: 0.07, sweep: 0.7 },
      ],
      eye: { at: 0.09, r: 0.026, ang: 16, col: '#d8d0b0' },
      color: { dorsal: '#56645c', flank: '#b4b8aa', belly: '#eceee6', line: [-0.3, 0.32, 0.1], fin: '#c49a48', stripes: { h: [0.12], w: 0.06, until: 0.92, col: '#d8a440' }, patch: { at: 0.07, around: 0.3, rs: 0.05, ra: 0.06, col: '#34362e' } },
      swim: { mode: 'lateral', freq: 2.4, amp: 0.08, waves: 0.6, head: 0, start: 0.45, pow: 2, flap: [0.2, 0, 0, 1] },
    },
    family: 'bony', show: 1, detail: 1, speed: [1.2, 3.5],
    beh: { kind: 'school', groups: 2, count: 8, radius: 4, sep: 1.6, sepK: 1.6, pull: 0.25, agility: 1.6, near: [15, 40], turn: 1, minWater: 6, site: 'wreck', leash: 45 },
  },
  {
    id: 'moray', name: 'Spotted moray', latin: 'Gymnothorax moringa',
    zones: ['wreck'], depth: [6, 30], time: 'any', rarity: 'common',
    size: [1.036, 1.764], weightK: 3.6, price: { base: 6, perKg: 2 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.7, spoon: 0.05, popper: 0, jig: 0.5, plug: 0 } },
    school: null, behaviour: 'reef',
    facts: [
      'Morays open and close their mouths to breathe, which makes them look fierce.',
      'They spend the day in a hole and hunt at night.',
    ],
    body: {
      plan: 'eel',
      shape: { at: [0, 0.05, 0.14, 0.5, 0.85, 1], depth: [0.035, 0.075, 0.085, 0.08, 0.06, 0.03], width: [0.03, 0.055, 0.06, 0.05, 0.035, 0.012] },
      tail: { kind: 'none' },
      fins: [
        { t: 'dorsal', at: 0.12, root: 0.86, h: 0.03, sweep: 0.15, shape: 'round' },
        { t: 'anal', at: 0.5, root: 0.48, h: 0.025, sweep: 0.15, shape: 'round' },
      ],
      eye: { at: 0.05, r: 0.012, ang: 30, col: '#e8d890' },
      color: { dorsal: '#4a3c20', flank: '#c4b07a', belly: '#dccca0', line: [-0.4, 0.4, 0.2], fin: '#a89058', spots: { cell: 0.024, r: 0.55, h: [-0.9, 1.1], s: [0.02, 1], col: '#2a2214', jitter: 0.35 } },
      swim: { mode: 'lateral', freq: 1.1, amp: 0.13, waves: 1.3, head: 0.25, start: 0, pow: 1, flap: [0, 0, 0, 1] },
    },
    family: 'bony', show: 1, detail: 1, speed: [0.3, 0.8],
    beh: { kind: 'reef', groups: 3, count: 1, radius: 1.5, pull: 0.5, agility: 1.2, near: [12, 30], above: 0.5, minWater: 5, site: 'wreck' },
  },
  // ---- Phase 4 additions ----
  {
    id: 'barracuda', name: 'Great barracuda', latin: 'Sphyraena barracuda',
    zones: ['wreck', 'reef'], depth: [2, 25], time: 'any', rarity: 'uncommon',
    size: [0.8, 1.6], weightK: 6, price: { base: 15, perKg: 2 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['spoon', 'plug', 'popper'], jumps: true },
    school: null, behaviour: 'cruise',
    facts: [
      'Barracudas hang still near the surface and follow divers out of curiosity.',
      'They are attracted to anything shiny, so take off your rings before a dive.',
    ],
    body: {
      plan: 'elongate', tail: 'forked', tailColour: '#2a3236',
      colors: { dorsal: '#4a5a62', flank: '#c4ccd0', belly: '#f2f4f4', fin: '#5a666c' },
      pattern: [
        { type: 'saddle', n: 18, from: 0.25, to: 0.8, width: 0.3, bottom: 0.15, colour: '#3a464c' },
        { type: 'spots', size: 0.045, fill: 0.4, from: 0.55, to: 0.92, top: -0.1, bottom: -0.8, colour: '#1a1e22' },
      ],
    },
  },
];

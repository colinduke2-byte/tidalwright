// Seagrass flats species. Format: species/README.md. Check with: node species/validate.mjs
export default [
  {
    id: 'bonefish', name: 'Bonefish', latin: 'Albula vulpes',
    zones: ['flats'], depth: [0.6, 3], time: 'any', rarity: 'common',
    size: [0.444, 0.756], weightK: 13, price: { base: 10, perKg: 6 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, spoon: 0.3, popper: 0, jig: 0.7, plug: 0 } },
    school: { size: [6, 6] }, behaviour: 'school',
    facts: [
      'Bonefish feed with their heads down on shallow flats, so their tails sometimes poke out of the water.',
      'Their silver sides make them almost invisible over white sand.',
    ],
    body: {
      plan: 'fusiform',
      shape: { at: [0, 0.1, 0.3, 0.58, 0.82, 1], depth: [0.04, 0.15, 0.2, 0.17, 0.08, 0.05], width: [0.03, 0.08, 0.11, 0.09, 0.045, 0.03], centre: [-0.015, 0, 0, 0, 0, 0] },
      tail: { kind: 'forked', len: 0.2, span: 0.32 },
      fins: [
        { t: 'dorsal', at: 0.38, root: 0.14, h: 0.11, sweep: 0.5, shape: 'falcate' },
        { t: 'pectoral', at: 0.25, root: 0.03, h: 0.1, sweep: 0.9, elev: -25, flap: 1 },
        { t: 'pelvic', at: 0.5, root: 0.03, h: 0.07, sweep: 0.7 },
        { t: 'anal', at: 0.76, root: 0.06, h: 0.05, sweep: 0.5 },
      ],
      eye: { at: 0.1, r: 0.03, ang: 18, col: '#e0e8ec' },
      color: { dorsal: '#6a8288', flank: '#c8d4d6', belly: '#f4f8f8', line: [-0.25, 0.35, 0.1], fin: '#a8b8bc', stripes: { h: [0.15, 0.35, 0.55], w: 0.025, until: 0.85, col: '#8aa0a6' } },
      swim: { mode: 'lateral', freq: 2.6, amp: 0.08, waves: 0.8, head: 0.04, start: 0.3, pow: 1.6, flap: [0.3, 0, 0, 0.8] },
    },
    family: 'bony', show: 1.15, detail: 1, speed: [0.6, 2.5],
    beh: { kind: 'school', groups: 3, count: 6, radius: 2.5, sep: 1, sepK: 1.6, pull: 0.25, agility: 1.8, near: [10, 30], turn: 1, minWater: 0.8, above: 0.45 },
  },
  {
    id: 'permit', name: 'Permit', latin: 'Trachinotus falcatus',
    zones: ['flats'], depth: [1, 4], time: 'any', rarity: 'uncommon',
    size: [0.592, 1.008], weightK: 19.5, price: { base: 14, perKg: 3.5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.8, spoon: 0.2, popper: 0.1, jig: 0.9, plug: 0 } },
    school: { size: [4, 4] }, behaviour: 'school',
    facts: [
      'Permit are wary and hard to fool, which makes them a prize for anglers.',
      'They crush crabs and clams with their strong throat teeth.',
    ],
    body: {
      plan: 'deep',
      shape: { at: [0, 0.1, 0.3, 0.55, 0.82, 1], depth: [0.08, 0.34, 0.42, 0.34, 0.12, 0.06], width: [0.03, 0.08, 0.1, 0.08, 0.04, 0.025], centre: [-0.06, 0, 0.01, 0, 0, 0] },
      tail: { kind: 'forked', len: 0.22, span: 0.44, col: '#3a3c40' },
      fins: [
        { t: 'dorsal', at: 0.42, root: 0.3, h: 0.14, sweep: 0.5, shape: 'falcate', col: '#3a3c40' },
        { t: 'anal', at: 0.5, root: 0.28, h: 0.14, sweep: 0.5, shape: 'falcate', col: '#3a3c40' },
        { t: 'pectoral', at: 0.25, root: 0.03, h: 0.12, sweep: 1.1, elev: -15, shape: 'falcate', flap: 1 },
        { t: 'pelvic', at: 0.3, root: 0.03, h: 0.06, sweep: 0.6, col: '#e0a040' },
      ],
      eye: { at: 0.11, r: 0.035, ang: 20, col: '#e8e4d0' },
      color: { dorsal: '#5a646a', flank: '#c8ccce', belly: '#f2f0e4', line: [-0.3, 0.3, 0.12], fin: '#3a3c40' },
      swim: { mode: 'lateral', freq: 2, amp: 0.075, waves: 0.7, head: 0.03, start: 0.4, pow: 1.8, flap: [0.2, 0, 0, 1] },
    },
    family: 'bony', show: 1.05, detail: 1, speed: [0.7, 2.4],
    beh: { kind: 'school', groups: 2, count: 4, radius: 3, sep: 1.2, sepK: 1.5, pull: 0.2, agility: 1.5, near: [12, 35], turn: 0.9, minWater: 1.2 },
  },
  // ---- Phase 4 additions ----
  {
    id: 'tarpon', name: 'Tarpon', latin: 'Megalops atlanticus',
    zones: ['flats', 'open'], depth: [1, 12], time: 'dusk', rarity: 'uncommon',
    size: [1.0, 2.0], weightK: 9, price: { base: 20, perKg: 1.5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.7, spoon: 0.8, popper: 1.2, jig: 0.3, plug: 0.6 }, jumps: true },
    school: { size: [3, 6] }, behaviour: 'school',
    facts: [
      'The silver king: tarpon leap high out of the water again and again when hooked.',
      'They can gulp air from the surface, so they live in warm water with little oxygen.',
    ],
    body: {
      plan: 'fusiform', deep: 1.15, wide: 1.1, dorsal: 'single', tail: 'deepfork', eye: 'big',
      colors: { dorsal: '#4a6a78', flank: '#d4dee2', belly: '#f6f8f8', fin: '#7a8a90' },
      pattern: [{ type: 'scutes', size: 0.06, line: 0.06, from: 0.12, to: 0.97, bottom: -1.1, top: 1.1, colour: '#93a6ad' }],
    },
  },
  {
    id: 'peacockflounder', name: 'Peacock flounder', latin: 'Bothus lunatus',
    zones: ['flats', 'reef'], depth: [1, 20], time: 'any', rarity: 'uncommon',
    size: [0.25, 0.45], weightK: 10, price: { base: 8, perKg: 10 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait', 'jig'] },
    school: null, behaviour: 'reef',
    facts: [
      'A flounder lies flat on the sand with both eyes on its upper side.',
      'It changes colour to match the seabed in seconds; only its blue rings give it away.',
    ],
    body: {
      plan: 'flatfish', colors: { dorsal: '#8a7a5a', flank: '#a8946a', belly: '#f4efe2', fin: '#9a8a66' }, eyeColour: '#d8c890',
      pattern: [{ type: 'spots', size: 0.07, fill: 0.5, bottom: 0, jitter: 0.4, colour: '#5aa0d8' }],
    },
    beh: { above: 0.12 },
  },
];

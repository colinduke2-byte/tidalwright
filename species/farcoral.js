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

  // ---- Phase 12 task 1.5: ten more Indo-Pacific species for the far coral chain. Built from existing plans, fin sets and
  // patterns only. Home already has the giant trevally, the Moorish idol and the giant clam, so their look-alikes stand in
  // here under their own ids (bigeye trevally, pennant bannerfish, fluted clam in critters-species.js).
  {
    id: 'bumpheadparrot', name: 'Bumphead parrotfish', latin: 'Bolbometopon muricatum',
    zones: ['reef'], depth: [1, 30], time: 'day', rarity: 'rare',
    size: [0.8, 1.3], weightK: 20, price: null,
    catch: { spear: false, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [3, 6] }, behaviour: 'school', protected: 'Bumphead parrotfish are protected here. Photograph the herd and let it graze.',
    facts: [
      'A bumphead parrotfish herd grazes on the reef together and can bite off and crunch up living coral with its fused teeth.',
      'Adults grow a steep, bony forehead. They sleep together in a reef cave at night.',
    ],
    body: {
      plan: 'deep', deep: 1.1, wide: 1.1, dorsal: 'long', anal: 'long', pectoral: 'round', tail: 'emarginate', eye: 'normal', eyeColour: '#d8c070',
      shape: { at: [0, 0.05, 0.14, 0.4, 0.7, 0.9, 1], depth: [0.1, 0.36, 0.52, 0.36, 0.22, 0.12, 0.1], width: [0.08, 0.15, 0.17, 0.15, 0.09, 0.05, 0.04], belly: 0.5 },
      colors: { dorsal: '#3f5a50', flank: '#58786a', belly: '#9ab0a0', fin: '#46665a' },
      pattern: [
        { type: 'gradient', from: 0, to: 0.22, colour: '#b6c8b0', strength: 0.8 },
        { type: 'spots', size: 0.02, fill: 0.2, from: 0.3, to: 0.9, bottom: -0.4, top: 0.8, colour: '#a8bcae' },
      ],
    },
    detail: 2,
  },
  {
    id: 'bigeyetrevally', name: 'Bigeye trevally', latin: 'Caranx sexfasciatus',
    zones: ['reef', 'open'], depth: [2, 40], time: 'any', rarity: 'common',
    size: [0.5, 0.9], weightK: 20, price: { base: 6, perKg: 5 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.6, spoon: 0.6, popper: 1.4, jig: 1, plug: 1 } },
    school: { size: [4, 8] }, behaviour: 'school',
    facts: [
      'Bigeye trevally hang in tight, slow schools by day and fan out over the reef to hunt at night.',
      'The eye is large and the last tip of the second back fin is pale. Old fish darken.',
    ],
    body: {
      plan: 'fusiform', deep: 1.2, wide: 0.9, dorsal: 'spiny', pectoral: 'long', anal: 'round', tail: 'deepfork', eye: 'big',
      colors: { dorsal: '#4a6070', flank: '#b4c0c4', belly: '#eef0ec', fin: '#6a7a84' }, tailColour: '#5c6c76',
      pattern: [{ type: 'patch', at: 0.22, around: 0.5, size: [0.04, 0.05], colour: '#3a464e' }],
    },
  },
  {
    id: 'titantrigger', name: 'Titan triggerfish', latin: 'Balistoides viridescens',
    zones: ['reef'], depth: [2, 50], time: 'day', rarity: 'uncommon',
    size: [0.45, 0.7], weightK: 22, price: { base: 14, perKg: 8 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 25, minWater: 4 },
    facts: [
      'The titan triggerfish is the largest triggerfish. In nesting season it guards its patch and will charge a passing diver.',
      'It crunches urchins and crabs with strong teeth, and blasts sand away from its food.',
    ],
    body: {
      plan: 'disc', deep: 1.05, dorsal: 'long', anal: 'long', pectoral: 'small', tail: 'lunate', eye: 'normal', eyeColour: '#c8902a',
      colors: { dorsal: '#6a7a30', flank: '#a2a84a', belly: '#d8d890', fin: '#8a9238' }, tailColour: '#7a8434',
      pattern: [
        { type: 'scutes', size: 0.05, line: 0.12, from: 0.2, to: 0.95, bottom: -0.7, top: 0.9, colour: '#4a5424' },
        { type: 'patch', at: 0.08, around: 0.62, size: [0.2, 0.18], colour: '#e2c248' },
      ],
      addFins: [{ t: 'spines', n: 1, len: 0.12, from: 0.3, to: 0.34 }],
    },
  },
  {
    id: 'redtoothtrigger', name: 'Redtooth triggerfish', latin: 'Odonus niger',
    zones: ['reef'], depth: [3, 40], time: 'day', rarity: 'common',
    size: [0.2, 0.4], weightK: 22, price: { base: 7, perKg: 10 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: { size: [4, 8] }, behaviour: 'school',
    facts: [
      'Redtooth triggerfish gather in loose clouds above the reef face where the current brings plankton.',
      'The teeth are red and the body is a deep blue-purple, with a deeply forked tail.',
    ],
    body: {
      plan: 'disc', deep: 0.95, dorsal: 'long', anal: 'long', pectoral: 'small', tail: 'deepfork', eye: 'normal', eyeColour: '#e8c040',
      colors: { dorsal: '#262a8a', flank: '#3a44b0', belly: '#5a68c8', fin: '#3a60c0' }, tailColour: '#4aa8b8',
      pattern: [
        { type: 'patch', at: 0.04, around: 0.55, size: [0.07, 0.1], colour: '#d8301e' },
        { type: 'gradient', from: 0.8, to: 0.97, colour: '#3aa8a8', strength: 0.7 },
      ],
      addFins: [{ t: 'spines', n: 1, len: 0.1, from: 0.3, to: 0.34 }],
    },
    detail: 1,
  },
  {
    id: 'pennantbanner', name: 'Pennant bannerfish', latin: 'Heniochus diphreutes',
    zones: ['reef'], depth: [3, 70], time: 'day', rarity: 'common',
    size: [0.12, 0.2], weightK: 16, price: { base: 5, perKg: 30 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [5, 9] }, behaviour: 'school',
    facts: [
      'Pennant bannerfish swim in schools above the reef and trail a long white streamer from the back fin.',
      'They look like the Moorish idol, but the snout is short and the tail is white, not black.',
    ],
    body: {
      plan: 'disc', deep: 1.1, dorsal: 'banner', anal: 'arch', pectoral: 'small', tail: 'emarginate', eye: 'normal',
      colors: { dorsal: '#f6f4ea', flank: '#f8f6ee', belly: '#fbfaf4', fin: '#f4f0e0' }, tailColour: '#f6f4ea',
      pattern: [
        { type: 'bands', at: [0.3, 0.66], width: 0.1, colour: '#1c1c22', curve: 0.05 },
        { type: 'gradient', from: 0.62, to: 0.8, colour: '#f2cc2a', strength: 0.5 },
      ],
    },
    detail: 0,
  },
  {
    id: 'clarkanemone', name: "Clark's anemonefish", latin: 'Amphiprion clarkii',
    zones: ['reef'], depth: [1, 25], time: 'day', rarity: 'common',
    size: [0.1, 0.15], weightK: 13, price: { base: 6, perKg: 60 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.8, spoon: 0.04, popper: 0, jig: 0, plug: 0 } },
    school: { size: [3, 3] }, behaviour: 'reef',
    facts: [
      "Clark's anemonefish lives in the tentacles of one anemone and defends it against much larger fish.",
      'It is dark brown with two white bars and a yellow tail, and it is the most widespread anemonefish.',
    ],
    body: {
      plan: 'deep',
      shape: { at: [0, 0.12, 0.35, 0.6, 0.85, 1], depth: [0.06, 0.28, 0.38, 0.34, 0.2, 0.15], width: [0.04, 0.13, 0.17, 0.15, 0.08, 0.05] },
      tail: { kind: 'rounded', len: 0.2, span: 0.32 },
      fins: [
        { t: 'dorsal', at: 0.3, root: 0.44, h: 0.13, sweep: 0.5, shape: 'round' },
        { t: 'pectoral', at: 0.3, root: 0.05, h: 0.16, sweep: 0.5, elev: -15, shape: 'round', flap: 1 },
        { t: 'pelvic', at: 0.38, root: 0.04, h: 0.1, sweep: 0.6, shape: 'round' },
        { t: 'anal', at: 0.68, root: 0.16, h: 0.11, sweep: 0.4, shape: 'round' },
      ],
      eye: { at: 0.13, r: 0.045, ang: 22, col: '#d8a050' },
      color: { dorsal: '#2c2016', flank: '#3a2a1a', belly: '#6a4a24', line: [-0.45, 0.5, 0.2], fin: '#e0a82a', tip: ['#f2d640', 0.78], bands: { at: [0.2, 0.52], w: 0.055, edge: 0.018, curve: -0.05, col: '#f6f2e4', edgeCol: '#18161c' } },
      swim: { mode: 'lateral', freq: 3.2, amp: 0.07, waves: 0.8, head: 0.06, start: 0.3, pow: 1.4, flap: [0.6, 0, 0, 1.4] },
    },
    family: 'bony', show: 3.2, detail: 1, speed: [0.35, 1],
    beh: { kind: 'reef', groups: 3, count: 3, radius: 1.2, sep: 0.35, sepK: 1.5, pull: 0.5, agility: 2.5, near: [8, 22], above: 1.1 },
  },
  {
    id: 'redbasssnapper', name: 'Red bass', latin: 'Lutjanus bohar',
    zones: ['reef', 'wreck'], depth: [4, 80], time: 'any', rarity: 'uncommon',
    size: [0.4, 0.75], weightK: 15, price: { base: 10, perKg: 7 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 1, jig: 1, plug: 0.8, popper: 0.6 } },
    school: null, behaviour: 'reef',
    beh: { site: 'bommie', leash: 40, minWater: 5 },
    facts: [
      'The red bass is a big, solitary snapper that hunts reef fish from the edge of the drop-off.',
      'Young fish have two white spots on the back. The flesh of big adults can carry reef poison, so the fish is better left alone at the table.',
    ],
    body: {
      plan: 'fusiform', deep: 1.1, dorsal: 'spiny', anal: 'round', pectoral: 'long', tail: 'emarginate', eye: 'normal', eyeColour: '#d86a3a',
      colors: { dorsal: '#8a3a30', flank: '#b8584a', belly: '#e4b0a0', fin: '#a84a3e' },
      pattern: [{ type: 'gradient', from: 0, to: 0.3, colour: '#8a4a42', strength: 0.5 }],
    },
  },
  {
    id: 'lyretailanthias', name: 'Sea goldie', latin: 'Pseudanthias squamipinnis',
    zones: ['reef'], depth: [2, 35], time: 'day', rarity: 'common',
    size: [0.07, 0.12], weightK: 12, price: { base: 3, perKg: 30 },
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] },
    school: { size: [10, 18] }, behaviour: 'school',
    facts: [
      'Sea goldies feed in clouds above the coral and dive into it when a hunter comes by.',
      'Every school has a few big purple males among many orange females. When the male dies, the biggest female changes sex.',
    ],
    body: {
      plan: 'fusiform', deep: 0.9, wide: 0.7, dorsal: 'long', anal: 'round', pectoral: 'long', tail: 'forked', eye: 'big',
      colors: { dorsal: '#f08a2a', flank: '#f6a23a', belly: '#f8cfa0', fin: '#f6a840' }, tailColour: '#f6b04a',
      pattern: [{ type: 'stripes', at: [0.2], width: 0.05, colour: '#e86a70', to: 0.5 }],
    },
    detail: 0,
  },
  {
    id: 'greyreefshark', name: 'Grey reef shark', latin: 'Carcharhinus amblyrhynchos',
    zones: ['reef', 'open'], depth: [3, 60], time: 'any', rarity: 'uncommon',
    size: [1.5, 2.4], weightK: 5.6, price: { base: 6, perKg: 1 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: ['bait'] },
    school: null, behaviour: 'patrol',
    facts: [
      'Grey reef sharks patrol the outer face of a reef and the mouths of passes, where the current brings fish.',
      'A threatened one arches its back, drops its pectoral fins and swims stiffly. Give it room.',
    ],
    body: {
      plan: 'shark',
      shape: { at: [0, 0.07, 0.25, 0.45, 0.75, 1], depth: [0.03, 0.09, 0.16, 0.17, 0.09, 0.045], width: [0.05, 0.13, 0.17, 0.15, 0.07, 0.035], centre: [0.015, 0.01, 0, 0, 0, 0.005], belly: 0.45 },
      tail: { kind: 'heterocercal', len: 0.25, span: 0.32, lower: 0.55 },
      fins: [
        { t: 'dorsal', at: 0.38, root: 0.13, h: 0.11, sweep: 0.7, shape: 'falcate' },
        { t: 'dorsal', at: 0.78, root: 0.04, h: 0.03, sweep: 0.8 },
        { t: 'anal', at: 0.8, root: 0.04, h: 0.03, sweep: 0.8 },
        { t: 'pectoral', at: 0.28, root: 0.07, h: 0.19, sweep: 1.1, elev: -14, shape: 'falcate', flap: 1 },
        { t: 'pelvic', at: 0.6, root: 0.05, h: 0.06, sweep: 0.8, elev: -30 },
      ],
      eye: { at: 0.11, r: 0.016, ang: 18, col: '#3a3a30' },
      color: { dorsal: '#5e6560', flank: '#8c918a', belly: '#f2f0e8', line: [-0.35, 0.1, 0.08], fin: '#6c726c', tip: ['#16181a', 0.78] },
      swim: { mode: 'lateral', freq: 0.8, amp: 0.09, waves: 0.85, head: 0.03, start: 0.18, pow: 1.4, flap: [0.06, 0, 0, 0.5] },
    },
    family: 'shark', show: 1, detail: 1, speed: [1.5, 3.2],
    beh: { kind: 'patrol', groups: 2, count: 1, pull: 0.6, agility: 1.2, near: [24, 50], minWater: 6 },
  },
  {
    id: 'dogtoothtuna', name: 'Dogtooth tuna', latin: 'Gymnosarda unicolor',
    zones: ['reef', 'deep'], depth: [8, 80], time: 'day', rarity: 'rare',
    size: [1, 1.7], weightK: 14, price: { base: 20, perKg: 6 },
    catch: { spear: true, rod: true, hand: false, trap: false, lures: { bait: 0.5, spoon: 0.4, popper: 1.4, jig: 1.6, plug: 1 }, jumps: false },
    school: null, behaviour: 'cruise',
    facts: [
      'The dogtooth tuna is a fast, powerful hunter of the outer reef wall, named for its large conical teeth.',
      'It is dark blue-grey above and silver below, and unlike most tuna it often hunts alone.',
    ],
    body: {
      plan: 'tuna', dorsal: 'split', tail: 'lunate', finlets: true, finletColour: '#9aa8b0', pectoral: 'small',
      colors: { dorsal: '#1c3248', flank: '#7a94a8', belly: '#e6ecee', fin: '#3c5468' },
      pattern: [{ type: 'stripes', at: [0.1], width: 0.04, colour: '#a8b8c2', to: 0.9 }],
    },
    detail: 2,
  },
];

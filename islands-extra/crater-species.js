// Emberpeak crater lake fish (Phase 4, agent T). Species data in the species/README.md format, NOT wired into
// species/index.js: the lead (or a species batch agent) copies these entries into a batch file. Until then the lake's hand
// line (islands-extra/emberpeak.js) catches them by these ids and the market prices them from catch.js ZONE_PRICES.
// They live only in the warm, mineral water of the crater lake, so nothing should spawn them in the sea: `behaviour: 'hover'`
// (reserved, spawns nothing) and the extra field `lake: 'crater'` mark them; zones lists the nearest sea kind only so the
// validator is happy. `rod: false` keeps them out of the sea rod tables; the lake line uses `lakeWeight` and `time`.
export default [
  {
    id: 'sulphurmolly', name: 'Sulphur molly', latin: 'Poecilia sulphuraria',
    zones: ['flats'], depth: [0, 2], time: 'any', rarity: 'common', lake: 'crater', lakeWeight: 5,
    size: [0.04, 0.08], weightK: 12, price: { base: 6, perKg: 0 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: ['bait'] },
    school: { size: [6, 14] }, behaviour: 'hover',
    facts: [
      'Sulphur mollies live in springs so full of hydrogen sulphide that almost nothing else can breathe there.',
      'They skim the thin layer of better water at the very surface, gulping at it with their upturned mouths.',
    ],
    body: { plan: 'fusiform', deep: 1.05, dorsal: 'single', tail: 'rounded', colors: { dorsal: '#6f7a5a', flank: '#c9c49a', belly: '#efe8cf', fin: '#b8a860' } },
  },
  {
    id: 'cratercichlid', name: 'Crater cichlid', latin: 'Amphilophus sp.',
    zones: ['flats'], depth: [0, 8], time: 'day', rarity: 'uncommon', lake: 'crater', lakeWeight: 3,
    size: [0.14, 0.3], weightK: 18, price: { base: 10, perKg: 22 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: ['bait'] },
    school: null, behaviour: 'hover',
    facts: [
      'Crater cichlids evolve fast: lakes in neighbouring craters each hold their own kind, found nowhere else.',
      'Some are born dark and turn gold as they grow, so a lake can look full of embers.',
    ],
    body: { plan: 'deep', deep: 1.1, dorsal: 'long', anal: 'long', tail: 'rounded', colors: { dorsal: '#d0782a', flank: '#f0a23a', belly: '#f8d48a', fin: '#e08a30' } },
  },
  {
    id: 'arrowcichlid', name: 'Arrow cichlid', latin: 'Amphilophus zaliosus',
    zones: ['flats'], depth: [2, 20], time: 'dusk', rarity: 'uncommon', lake: 'crater', lakeWeight: 2,
    size: [0.12, 0.24], weightK: 13, price: { base: 12, perKg: 30 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: ['bait'] },
    school: { size: [2, 5] }, behaviour: 'hover',
    facts: [
      'The arrow cichlid is slimmer than its relatives and hunts in the open water of deep crater lakes.',
      'Its whole family split from the shore cichlids after the lake filled, in only a few thousand years.',
    ],
    body: { plan: 'fusiform', deep: 0.95, dorsal: 'long', tail: 'emarginate', colors: { dorsal: '#4a5a52', flank: '#9aa89a', belly: '#e2e6da', fin: '#7a8a7e' },
      pattern: [{ type: 'bars', n: 6, colour: '#3a4640' }] },
  },
  {
    id: 'embereel', name: 'Ember eel', latin: 'Monopterus sp.',
    zones: ['flats'], depth: [1, 12], time: 'night', rarity: 'rare', lake: 'crater', lakeWeight: 0.6,
    size: [0.4, 0.9], weightK: 2.2, price: { base: 30, perKg: 40 },
    catch: { spear: false, rod: false, hand: true, trap: false, lures: ['bait'] },
    school: null, behaviour: 'hover',
    facts: [
      'Swamp eels like this one gulp air at the surface and can live in water too warm and stale for other fish.',
      'Fishers on Emberpeak say the big ones only bite on the nights the mountain glows.',
    ],
    body: { plan: 'eel', wide: 0.9, deep: 1.0, dorsal: 'ribbon', pectoral: 'small', tail: 'none', colors: { dorsal: '#3a2620', flank: '#7a3a24', belly: '#d07a3a', fin: '#5a2a1a' } },
  },
];

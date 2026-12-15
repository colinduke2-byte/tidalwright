// Tidewright: the far coral chain's wreck (Phase 12; docs/PHASE12.md section 4, task 2.6). Data only; no home-bound import.
//
// WRECK is merged over the steamer's record in layout.js WRECKS ({ id: 'coral-steamer', type: 'steamer', x, z, heading, roll, r,
// seed }, on the wall's terrace at 28 to 40 m). id, type, x and z stay layout.js's: the tests and the wreck zone read them there.
// The fields below are task 1.7's region wreck contract (the header of wrecks.js): her own loot, era, pages and pick points.
//
// She is the Helford, an inter-island steamer that ran copra, pearl shell and mail between the far islands and Gullhaven about
// ninety years ago, and went onto the Long Reef in the middle watch. Her hull is zones.js's steamer, broken in two; the points
// are in each half's own frame (bow toward +z, y up from the keel), at places the home steamer's interior keeps clear: the bow
// half's hold floor is at 1.3 m (the hold to z 14, the forepeak beyond), the stern half's engine room floor at 2.0 m and its
// shaft tunnel floor at 1.95 m. tests/region/coral-story.mjs streams her and takes every point.
// Loot ids carry the region prefix, so they cannot meet another region's in catch.js LOOT_PRICES or a save.
export const WRECK = {
  name: 'The Helford',
  era: 'An inter-island steamer, about ninety years ago',
  loot: {
    'coral-pearlshell': { name: 'Crate of pearl shell', weight: 5, length: 0.45, price: 180 },
    'coral-purserseal': { name: 'Purser\'s brass seal', weight: 0.3, length: 0.08, price: 70 },
  },
  pages: [
    { id: 'manifest', title: 'A copra manifest',
      text: 'Steamer Helford, round the far islands and back to Gullhaven. Copra, three hundred sacks. Pearl shell, eleven crates. Dried fish, forty bales. Mail, one bag in and two bags out. Deck passengers, six, and a pig that is not on this manifest. Wind fresh from the east. Glass steady.' },
    { id: 'mate', title: 'The mate\'s pocket book',
      text: 'The stones on the reef by the pass are not channel marks, whatever the old man says. I took bearings off six of them with the hand compass. They stand on one line round the north side of the ring, and the last one points out to sea, north-east, at nothing at all. I have copied the knot cut on it. E. Fenwick, mate.' },
    { id: 'log', title: 'The last page of the log',
      text: 'Fast on the crest of the Long Reef in the middle watch. The current set us east faster than the log allowed. The engine room is flooding. All hands and the six passengers are in the boats for the lagoon. The pig swam. When the tide makes she will slide off the face. I am leaving the log on the stand. J. Treloar, master.' },
  ],
  pick: [
    // the bow half: the cargo hold and the forepeak
    { id: 'pearlshell', kind: 'loot', loot: 'coral-pearlshell', part: 'bow', x: 1.0, y: 1.35, z: 5.0, ry: 0.2, look: 'crate' },
    { id: 'manifest', kind: 'page', page: 'manifest', part: 'bow', x: 0.6, y: 1.63, z: 11.4, ry: 0.2 },
    { id: 'cashbox', kind: 'chest', loot: 'coral-purserseal', amount: 180, part: 'bow', x: -1.0, y: 1.35, z: 16.4, ry: 0.4, label: 'open the purser\'s cash box' },
    { id: 'mate', kind: 'page', page: 'mate', part: 'bow', x: 0.2, y: 1.35, z: 18.4, ry: 1.0 },
    // the stern half: the engine room (the log on the control stand) and the shaft tunnel
    { id: 'telegraph', kind: 'loot', loot: 'telegraph', part: 'stern', x: -1.6, y: 2.05, z: -3.9, ry: 0.3 },
    { id: 'log', kind: 'page', page: 'log', part: 'stern', x: -2.0, y: 3.12, z: -2.6, ry: 0.8 },
    { id: 'tin', kind: 'money', amount: 40, part: 'stern', x: -0.3, y: 1.95, z: -16.5, label: 'open the stoker\'s tin' },
  ],
};
